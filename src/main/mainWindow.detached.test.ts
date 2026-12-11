/**
 * Fenêtres de compétition détachées (ADR-0061), côté main : window.open autorisé pour la page
 * de l'application sur une épreuve seulement, même préload, même sécurité, CSP stricte,
 * fermées avec la fenêtre principale.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as path from 'path';
import { pathToFileURL } from 'url';

type Handler = (...args: unknown[]) => unknown;

class FakeContents {
  static next = 1;
  id = FakeContents.next++;
  handlers: Record<string, Handler[]> = {};
  openHandler: Handler | null = null;
  session = {
    setPermissionRequestHandler: vi.fn(),
    setPermissionCheckHandler: vi.fn(),
    webRequest: { onHeadersReceived: vi.fn((fn: Handler) => (state.csp = fn)) },
  };
  on(event: string, fn: Handler) {
    (this.handlers[event] ??= []).push(fn);
    return this;
  }
  once(event: string, fn: Handler) {
    return this.on(event, fn);
  }
  emit(event: string, ...args: unknown[]) {
    for (const fn of this.handlers[event] ?? []) fn(...args);
  }
  setWindowOpenHandler(fn: Handler) {
    this.openHandler = fn;
  }
  openDevTools() {}
}

class FakeWindow {
  webContents = new FakeContents();
  handlers: Record<string, Handler[]> = {};
  close = vi.fn();
  destroy = vi.fn();
  maximize = vi.fn();
  setFullScreen = vi.fn();
  normalBounds = { x: 2000, y: 40, width: 1100, height: 800 };
  getBounds = () => ({ x: 0, y: 0, width: 1400, height: 900 });
  getNormalBounds = () => this.normalBounds;
  maximized = true;
  fullScreen = false;
  isMaximized = () => this.maximized;
  isFullScreen = () => this.fullScreen;
  loadFile = vi.fn();
  loadURL = vi.fn();
  constructor(public options?: unknown) {}
  on(event: string, fn: Handler) {
    (this.handlers[event] ??= []).push(fn);
    return this;
  }
  once(event: string, fn: Handler) {
    return this.on(event, fn);
  }
  emit(event: string, ...args: unknown[]) {
    for (const fn of this.handlers[event] ?? []) fn(...args);
  }
  isVisible() {
    return true;
  }
  isDestroyed() {
    return false;
  }
  show() {}
}

const primary = { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const second = { id: 2, workArea: { x: 1920, y: 0, width: 1280, height: 984 } };
const state: {
  csp: Handler | null;
  main: FakeWindow | null;
  displays: (typeof primary)[];
} = { csp: null, main: null, displays: [primary, second] };
const { openExternal } = vi.hoisted(() => ({ openExternal: vi.fn() }));

vi.mock('electron', () => ({
  BrowserWindow: vi.fn(function (this: unknown, options: unknown) {
    const win = new FakeWindow(options);
    state.main = win;
    return win;
  }),
  shell: { openExternal },
  screen: {
    getPrimaryDisplay: () => ({ workAreaSize: { width: 1920, height: 1080 } }),
    getAllDisplays: () => state.displays,
    getDisplayMatching: (r: { x: number }) => (r.x >= 1920 ? state.displays[1] : state.displays[0]),
  },
}));
vi.mock('./splash', () => ({ closeSplash: vi.fn() }));
vi.mock('./versionInfo', () => ({ getVersionInfo: () => ({ version: '0.0.0', build: 1 }) }));
vi.mock('./menuLabels', () => ({ getUiLanguage: () => 'fr', setUiLanguage: vi.fn() }));

import { createMainWindow } from './mainWindow';
import type { PlacementStore, WindowPlacement } from './detachedWindowPlacement';

const appUrl = (hash = '') =>
  pathToFileURL(path.join(__dirname, '../renderer/index.html')).href + hash;

describe('createMainWindow : fenêtres de compétition détachées (ADR-0061)', () => {
  let main: FakeWindow;
  const onDetachedWindow = vi.fn();
  let saved: Map<string, WindowPlacement>;
  beforeEach(() => {
    openExternal.mockClear();
    onDetachedWindow.mockClear();
    state.displays = [primary, second];
    saved = new Map();
    const detachedPlacements: PlacementStore = {
      get: id => saved.get(id),
      set: (id, p) => void saved.set(id, p),
    };
    createMainWindow({
      setMainWindow: vi.fn(),
      buildMenu: vi.fn(),
      onDetachedWindow,
      detachedPlacements,
    });
    main = state.main!;
  });

  const openFromMain = (url: string) =>
    main.webContents.openHandler!({ url }) as {
      action: string;
      overrideBrowserWindowOptions?: Record<string, unknown> & {
        webPreferences?: Record<string, unknown>;
      };
    };

  const createChild = (id = 'c1') => {
    const child = new FakeWindow();
    main.webContents.emit('did-create-window', child, { url: appUrl(`#detached=${id}`) });
    return child;
  };

  it('autorise la page de l’application sur une épreuve, avec le même préload', () => {
    const res = openFromMain(appUrl('#detached=c1'));
    expect(res.action).toBe('allow');
    const prefs = res.overrideBrowserWindowOptions!.webPreferences!;
    expect(String(prefs.preload)).toMatch(/preload\.js$/);
    expect(prefs.sandbox).toBe(true);
    expect(prefs.contextIsolation).toBe(true);
    expect(prefs.nodeIntegration).toBe(false);
  });

  it('refuse toute autre fenêtre : page sans épreuve, identifiant invalide, autre origine', () => {
    expect(openFromMain(appUrl()).action).toBe('deny');
    expect(openFromMain(appUrl('#detached=..%2Fx')).action).toBe('deny');
    expect(openFromMain('file:///etc/passwd#detached=c1').action).toBe('deny');
    expect(openFromMain('https://example.org/#detached=c1').action).toBe('deny');
    // Lien externe : navigateur du système, jamais une fenêtre de l'application
    expect(openExternal).toHaveBeenCalledWith('https://example.org/#detached=c1');
  });

  it('la fenêtre détachée n’ouvre aucune fenêtre à son tour', () => {
    const child = createChild();
    const res = child.webContents.openHandler!({ url: appUrl('#detached=c2') }) as {
      action: string;
    };
    expect(res.action).toBe('deny');
    expect(onDetachedWindow).toHaveBeenCalledWith(child);
  });

  it('navigation hors de l’application bloquée dans la fenêtre détachée', () => {
    const child = createChild();
    const blocked = { preventDefault: vi.fn() };
    child.webContents.emit('will-navigate', blocked, 'https://example.org/');
    expect(blocked.preventDefault).toHaveBeenCalled();
    const allowed = { preventDefault: vi.fn() };
    child.webContents.emit('will-navigate', allowed, appUrl('#detached=c1'));
    expect(allowed.preventDefault).not.toHaveBeenCalled();
    const webview = { preventDefault: vi.fn() };
    child.webContents.emit('will-attach-webview', webview);
    expect(webview.preventDefault).toHaveBeenCalled();
  });

  it('CSP stricte pour la fenêtre détachée, comme pour la principale', () => {
    const child = createChild();
    const cspFor = (webContentsId: number) => {
      let headers: Record<string, string[]> = {};
      state.csp!(
        { webContentsId, responseHeaders: {} },
        (r: { responseHeaders: typeof headers }) => {
          headers = r.responseHeaders;
        }
      );
      return headers['Content-Security-Policy'][0];
    };
    expect(cspFor(main.webContents.id)).not.toContain('unsafe-inline');
    expect(cspFor(child.webContents.id)).not.toContain('unsafe-inline');
    // Fenêtre d'impression (autre webContents) : styles en ligne permis (#1343)
    expect(cspFor(9999)).toContain('unsafe-inline');
  });

  it('fermer la fenêtre principale ferme les fenêtres détachées, sans confirmation', () => {
    const child = createChild();
    main.emit('closed');
    // destroy : pas de beforeunload, donc pas de question (comme l'arrêt avec des onglets modifiés)
    expect(child.destroy).toHaveBeenCalled();
    expect(child.close).not.toHaveBeenCalled();
    expect(saved.get('c1')).toBeDefined();
  });

  it('onglet Salle d’une journée (ADR-0067) : autorisé, place mémorisée sous day:<id>', () => {
    expect(openFromMain(appUrl('#detached-day=d1')).action).toBe('allow');
    expect(openFromMain(appUrl('#detached-day=..%2Fx')).action).toBe('deny');
    expect(openFromMain('https://example.org/#detached-day=d1').action).toBe('deny');
    const child = new FakeWindow();
    main.webContents.emit('did-create-window', child, { url: appUrl('#detached-day=d1') });
    child.emit('close');
    expect(saved.has('day:d1')).toBe(true);
  });

  it('plantage de la page principale (rechargée) : fenêtres détachées fermées', () => {
    const child = createChild();
    main.webContents.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 1 });
    expect(child.destroy).toHaveBeenCalled();
  });

  it('fermeture : écran, position, taille et agrandissement mémorisés pour l’épreuve', () => {
    const child = createChild('c7');
    child.emit('close');
    expect(saved.get('c7')).toEqual({
      bounds: { x: 2000, y: 40, width: 1100, height: 800 },
      displayId: 2,
      maximized: true,
      fullScreen: false,
    });
  });

  it('détacher de nouveau : la fenêtre reprend sa place, agrandie', () => {
    saved.set('c1', {
      bounds: { x: 2000, y: 40, width: 1100, height: 800 },
      displayId: 2,
      maximized: true,
      fullScreen: false,
    });
    const opts = openFromMain(appUrl('#detached=c1')).overrideBrowserWindowOptions!;
    expect(opts).toMatchObject({ x: 2000, y: 40, width: 1100, height: 800, minWidth: 1024 });
    const child = createChild('c1');
    expect(child.maximize).toHaveBeenCalled();
    expect(child.setFullScreen).not.toHaveBeenCalled();
  });

  it('second écran débranché : fenêtre centrée sur l’écran de la fenêtre principale', () => {
    saved.set('c1', {
      bounds: { x: 2000, y: 40, width: 1100, height: 800 },
      displayId: 2,
      maximized: false,
      fullScreen: false,
    });
    state.displays = [primary];
    const opts = openFromMain(appUrl('#detached=c1')).overrideBrowserWindowOptions!;
    expect(opts).toMatchObject({ x: 410, y: 120, width: 1100, height: 800 });
  });

  it('deuxième fenêtre au même endroit : décalée', () => {
    const placement = {
      bounds: { x: 2000, y: 40, width: 1100, height: 800 },
      displayId: 2,
      maximized: false,
      fullScreen: false,
    };
    saved.set('c1', placement);
    saved.set('c2', placement);
    createChild('c1');
    const opts = openFromMain(appUrl('#detached=c2')).overrideBrowserWindowOptions!;
    expect(opts).toMatchObject({ x: 2032, y: 72 });
  });

  it('plein écran : mémorisé à la fermeture, rendu au détachement suivant', () => {
    const child = createChild('c3');
    child.maximized = false;
    child.fullScreen = true;
    child.emit('close');
    expect(saved.get('c3')).toMatchObject({ maximized: false, fullScreen: true });
    openFromMain(appUrl('#detached=c3'));
    const again = createChild('c3');
    expect(again.setFullScreen).toHaveBeenCalledWith(true);
    expect(again.maximize).not.toHaveBeenCalled();
  });

  it('places mémorisées : aucune fenêtre détachée rouverte au démarrage', async () => {
    const { BrowserWindow } = await import('electron');
    vi.mocked(BrowserWindow).mockClear();
    saved.set('c1', {
      bounds: { x: 2000, y: 40, width: 1100, height: 800 },
      maximized: false,
      fullScreen: false,
    });
    createMainWindow({
      setMainWindow: vi.fn(),
      buildMenu: vi.fn(),
      onDetachedWindow,
      detachedPlacements: { get: id => saved.get(id), set: vi.fn() },
    });
    state.main!.webContents.emit('did-finish-load');
    expect(BrowserWindow).toHaveBeenCalledTimes(1);
    expect(onDetachedWindow).not.toHaveBeenCalled();
  });

  it('épreuve sans place mémorisée : taille par défaut', () => {
    const opts = openFromMain(appUrl('#detached=c1')).overrideBrowserWindowOptions!;
    expect(opts).toMatchObject({ width: 1400, height: 900 });
    expect(opts.x).toBeUndefined();
  });
});
