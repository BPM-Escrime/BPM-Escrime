/**
 * BPM - Escrime - Création de la fenêtre principale (sécurité #1148, CSP #1343, rechargement
 * après crash, menu natif au chargement) — extraite de main.ts, #1341.
 * Licensed under GPL-3.0
 */
import { BrowserWindow, shell, screen } from 'electron';
import * as path from 'path';
import { getUiLanguage, setUiLanguage } from './menuLabels';
import { closeSplash } from './splash';
import { getVersionInfo } from './versionInfo';
import {
  allowsInlineStyles,
  buildSessionCsp,
  isAllowedExternalUrl,
  isAppUrl,
  isPermissionAllowed,
  permissionCheckUrl,
} from './windowSecurity';
import { detachedWindowKey } from '../shared/utils/detachedCompetition';
import {
  cascade,
  fitPlacement,
  type DisplayArea,
  type FittedPlacement,
  type PlacementStore,
} from './detachedWindowPlacement';
import { logger, LogCategory } from '../shared/services/logger';
import { attachZoomShortcuts } from './zoomShortcuts';

export interface MainWindowContext {
  initialLang?: string;
  /** Publie (ou retire) la référence de la fenêtre principale pour le reste du main process */
  setMainWindow(win: BrowserWindow | null): void;
  buildMenu(language?: string): void;
  /** Fenêtre de compétition détachée créée (db:ready à chaque chargement, comme la principale) */
  onDetachedWindow?(win: BrowserWindow): void;
  /** Place des fenêtres détachées, par épreuve (ADR-0061) ; absente : place par défaut */
  detachedPlacements?: PlacementStore;
}

export function createMainWindow({
  initialLang,
  setMainWindow,
  buildMenu,
  onDetachedWindow,
  detachedPlacements,
}: MainWindowContext): void {
  const versionInfo = getVersionInfo();
  const workArea = screen.getPrimaryDisplay().workAreaSize; // Petits écrans (MacBook Neo 13" ~1204×720) : fenêtre bornée
  const webPreferences: Electron.WebPreferences = {
    nodeIntegration: false,
    contextIsolation: true,
    sandbox: true,
    preload: path.join(__dirname, 'preload.js'),
    v8CacheOptions: 'code',
    additionalArguments: initialLang ? [`--initial-lang=${initialLang}`] : [],
  };
  const icon = path.join(__dirname, '../../resources/icons/icon.png');
  let mainWindow: BrowserWindow | null = new BrowserWindow({
    width: Math.min(1400, workArea.width),
    height: Math.min(900, workArea.height),
    minWidth: Math.min(1024, workArea.width),
    minHeight: Math.min(768, workArea.height),
    show: false,
    backgroundColor: '#f3f4f6',
    title: `BPM - Escrime v${versionInfo.version} (Build #${versionInfo.build})`,
    webPreferences,
    icon,
  });

  setMainWindow(mainWindow);

  const showFallback = setTimeout(() => {
    if (mainWindow && !mainWindow.isVisible()) {
      closeSplash(() => mainWindow?.show());
    }
  }, 10000);
  mainWindow.once('ready-to-show', () => {
    clearTimeout(showFallback);
    closeSplash(() => mainWindow?.show());
  });

  // Sécurité (#1148) : ni navigation ni fenêtre hors de l'application
  const isDev = process.env.NODE_ENV === 'development';
  const appUrlOpts = { dev: isDev, rendererDir: path.join(__dirname, '../renderer') };
  const isApp = (url: string) => isAppUrl(url, appUrlOpts);
  const wc = mainWindow.webContents;
  const blockNavigation = (event: Electron.Event, url: string) => {
    if (isApp(url)) return;
    event.preventDefault();
    if (isAllowedExternalUrl(url)) void shell.openExternal(url);
  };
  const guardContents = (contents: Electron.WebContents) => {
    contents.on('will-navigate', blockNavigation);
    contents.on('will-redirect', blockNavigation);
    contents.on('will-attach-webview', event => event.preventDefault());
    // Ctrl + / Ctrl - / Ctrl 0 sur tout clavier (AZERTY, pavé numérique)
    attachZoomShortcuts(contents);
  };
  const openExternalOnly = ({ url }: { url: string }) => {
    if (isAllowedExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' as const };
  };
  guardContents(wc);

  // Fenêtres de compétition détachées (multi-écrans) : la page de l'application, sur une épreuve,
  // ouverte par la fenêtre principale seulement ; même préload, même sécurité. Fermées avec elle.
  const appContentsIds = new Set<number>([wc.id]);
  /** Fenêtre détachée → son épreuve */
  const detachedWindows = new Map<BrowserWindow, string>();
  // Place mémorisée de l'épreuve, ramenée sur un écran présent (écran débranché, ADR-0061)
  const placementFor = (competitionId: string): FittedPlacement | null => {
    const saved = detachedPlacements?.get(competitionId);
    if (!saved || !mainWindow) return null;
    const area = (d: Electron.Display): DisplayArea => ({ id: d.id, workArea: d.workArea });
    const fitted = fitPlacement(
      saved,
      screen.getAllDisplays().map(area),
      area(screen.getDisplayMatching(mainWindow.getBounds()))
    );
    const occupied = [...detachedWindows.keys()]
      .filter(w => !w.isDestroyed())
      .map(w => w.getNormalBounds());
    return {
      ...fitted,
      bounds: cascade(fitted.bounds, fitted.display.workArea, occupied),
    };
  };
  const pending = new Map<string, FittedPlacement>();
  wc.setWindowOpenHandler(details => {
    // Épreuve, ou onglet Salle d'une journée (`day:<id>`, ADR-0067 §6)
    const competitionId = isApp(details.url) ? detachedWindowKey(details.url) : null;
    if (!competitionId) return openExternalOnly(details);
    const placed = placementFor(competitionId);
    if (placed) pending.set(competitionId, placed);
    else pending.delete(competitionId);
    const area = placed?.display.workArea ?? workArea;
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        ...(placed?.bounds ?? {
          width: Math.min(1400, workArea.width),
          height: Math.min(900, workArea.height),
        }),
        minWidth: Math.min(1024, area.width),
        minHeight: Math.min(768, area.height),
        backgroundColor: '#f3f4f6',
        autoHideMenuBar: true,
        icon,
        webPreferences,
      },
    };
  });
  /** Place de la fenêtre mémorisée pour son épreuve (fermeture) */
  const rememberPlacement = (child: BrowserWindow) => {
    const competitionId = detachedWindows.get(child);
    if (!detachedPlacements || !competitionId || child.isDestroyed()) return;
    const bounds = child.getNormalBounds();
    detachedPlacements.set(competitionId, {
      bounds,
      displayId: screen.getDisplayMatching(bounds).id,
      maximized: child.isMaximized(),
      fullScreen: child.isFullScreen(),
    });
  };
  // Fenêtres détachées : elles dépendent de la page principale (rattachement, onglets). Détruites
  // sans confirmation (beforeunload), comme l'arrêt de l'application avec des onglets modifiés
  const closeDetachedWindows = () => {
    for (const child of [...detachedWindows.keys()]) {
      if (child.isDestroyed()) continue;
      rememberPlacement(child);
      child.destroy();
    }
  };
  wc.on('did-create-window', (child, details) => {
    const childContents = child.webContents;
    const childId = childContents.id;
    const competitionId = detachedWindowKey(details.url) ?? '';
    appContentsIds.add(childId);
    detachedWindows.set(child, competitionId);
    guardContents(childContents);
    childContents.setWindowOpenHandler(openExternalOnly);
    const placed = pending.get(competitionId);
    pending.delete(competitionId);
    if (placed?.maximized) child.maximize();
    if (placed?.fullScreen) child.setFullScreen(true);
    child.on('close', () => rememberPlacement(child));
    child.on('closed', () => {
      appContentsIds.delete(childId);
      detachedWindows.delete(child);
    });
    onDetachedWindow?.(child);
  });

  // Caméra (photo tireur) : application uniquement, vidéo seulement, jamais le micro
  const session = wc.session;
  session.setPermissionRequestHandler((contents, permission, callback, details) => {
    const url = details.requestingUrl || contents.getURL();
    const mediaTypes = (details as { mediaTypes?: string[] }).mediaTypes;
    callback(isPermissionAllowed(permission, url, isApp, mediaTypes));
  });
  session.setPermissionCheckHandler((contents, permission, requestingOrigin) =>
    isPermissionAllowed(
      permission,
      permissionCheckUrl(requestingOrigin, contents?.getURL() ?? ''),
      isApp
    )
  );

  // Security: Set CSP headers for all requests
  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    // Fenêtres de l'application : style-src strict ; impression / PDF : 'unsafe-inline' (#1343)
    const inline = allowsInlineStyles(details.webContentsId, appContentsIds);
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [buildSessionCsp(inline)],
        'X-Content-Type-Options': ['nosniff'],
        'X-Frame-Options': ['DENY'],
        'X-XSS-Protection': ['1; mode=block'],
        'Referrer-Policy': ['strict-origin-when-cross-origin'],
      },
    });
  });

  // Load the renderer
  if (process.env.NODE_ENV === 'development') {
    mainWindow.loadURL('http://localhost:8066');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    setMainWindow(null);
    closeDetachedWindows();
  });

  // Reload renderer when it crashes (blank screen symptom)
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    closeSplash();
    logger.error(LogCategory.SYSTEM, '[Main] Renderer process gone:', undefined, [
      details.reason,
      details.exitCode,
    ]);
    if (details.reason !== 'clean-exit') {
      // Page principale rechargée : les fenêtres détachées n'auraient plus de principale
      closeDetachedWindows();
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (process.env.NODE_ENV === 'development') {
            mainWindow.loadURL('http://localhost:8066');
          } else {
            mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
          }
        }
      }, 500);
    }
  });

  mainWindow.webContents.on('unresponsive', () => {
    logger.warn(LogCategory.SYSTEM, '[Main] Renderer became unresponsive');
  });

  mainWindow.webContents.on('responsive', () => {
    logger.info(LogCategory.SYSTEM, '[Main] Renderer became responsive again');
  });

  // Create application menu using saved language preference
  mainWindow.webContents.once('did-finish-load', async () => {
    if (initialLang) {
      setUiLanguage(initialLang);
    } else {
      try {
        const savedLang = await mainWindow!.webContents.executeJavaScript(
          'localStorage.getItem("bellepoule-language")'
        );
        if (savedLang && typeof savedLang === 'string') {
          setUiLanguage(savedLang);
        }
      } catch {
        // ignore
      }
    }
    buildMenu(getUiLanguage());
  });
}
