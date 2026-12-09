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

const state: { csp: Handler | null; main: FakeWindow | null } = { csp: null, main: null };
const { openExternal } = vi.hoisted(() => ({ openExternal: vi.fn() }));

vi.mock('electron', () => ({
  BrowserWindow: vi.fn(function (this: unknown, options: unknown) {
    const win = new FakeWindow(options);
    state.main = win;
    return win;
  }),
  shell: { openExternal },
  screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1920, height: 1080 } }) },
}));
vi.mock('./splash', () => ({ closeSplash: vi.fn() }));
vi.mock('./versionInfo', () => ({ getVersionInfo: () => ({ version: '0.0.0', build: 1 }) }));
vi.mock('./menuLabels', () => ({ getUiLanguage: () => 'fr', setUiLanguage: vi.fn() }));

import { createMainWindow } from './mainWindow';

const appUrl = (hash = '') =>
  pathToFileURL(path.join(__dirname, '../renderer/index.html')).href + hash;

describe('createMainWindow : fenêtres de compétition détachées (ADR-0061)', () => {
  let main: FakeWindow;
  const onDetachedWindow = vi.fn();
  beforeEach(() => {
    openExternal.mockClear();
    onDetachedWindow.mockClear();
    createMainWindow({ setMainWindow: vi.fn(), buildMenu: vi.fn(), onDetachedWindow });
    main = state.main!;
  });

  const openFromMain = (url: string) =>
    main.webContents.openHandler!({ url }) as {
      action: string;
      overrideBrowserWindowOptions?: { webPreferences?: Record<string, unknown> };
    };

  const createChild = () => {
    const child = new FakeWindow();
    main.webContents.emit('did-create-window', child);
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

  it('fermer la fenêtre principale ferme les fenêtres détachées', () => {
    const child = createChild();
    main.emit('closed');
    expect(child.close).toHaveBeenCalled();
  });

  it('plantage de la page principale (rechargée) : fenêtres détachées fermées', () => {
    const child = createChild();
    main.webContents.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 1 });
    expect(child.close).toHaveBeenCalled();
  });
});
