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
import { detachedCompetitionId } from '../shared/utils/detachedCompetition';
import { logger, LogCategory } from '../shared/services/logger';

export interface MainWindowContext {
  initialLang?: string;
  /** Publie (ou retire) la référence de la fenêtre principale pour le reste du main process */
  setMainWindow(win: BrowserWindow | null): void;
  buildMenu(language?: string): void;
  /** Fenêtre de compétition détachée créée (db:ready à chaque chargement, comme la principale) */
  onDetachedWindow?(win: BrowserWindow): void;
}

export function createMainWindow({
  initialLang,
  setMainWindow,
  buildMenu,
  onDetachedWindow,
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
  };
  const openExternalOnly = ({ url }: { url: string }) => {
    if (isAllowedExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' as const };
  };
  guardContents(wc);

  // Fenêtres de compétition détachées (multi-écrans) : la page de l'application, sur une épreuve,
  // ouverte par la fenêtre principale seulement ; même préload, même sécurité. Fermées avec elle.
  const appContentsIds = new Set<number>([wc.id]);
  const detachedWindows = new Set<BrowserWindow>();
  wc.setWindowOpenHandler(details => {
    if (!isApp(details.url) || !detachedCompetitionId(details.url))
      return openExternalOnly(details);
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        width: Math.min(1400, workArea.width),
        height: Math.min(900, workArea.height),
        minWidth: Math.min(1024, workArea.width),
        minHeight: Math.min(768, workArea.height),
        backgroundColor: '#f3f4f6',
        autoHideMenuBar: true,
        icon,
        webPreferences,
      },
    };
  });
  // Fenêtres détachées : elles dépendent de la page principale (rattachement, onglets)
  const closeDetachedWindows = () => {
    for (const child of detachedWindows) if (!child.isDestroyed()) child.close();
  };
  wc.on('did-create-window', child => {
    const childContents = child.webContents;
    const childId = childContents.id;
    appContentsIds.add(childId);
    detachedWindows.add(child);
    guardContents(childContents);
    childContents.setWindowOpenHandler(openExternalOnly);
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
