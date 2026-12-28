/**
 * Mise à jour automatique au démarrage (docs/adr/0077) : le contrôle de démarrage installe
 * sans fenêtre, jamais un contrôle périodique ni hors Windows.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

const h = vi.hoisted(() => ({
  userData: '',
  releases: [] as unknown[],
  verify: true,
  openPathError: '',
}));

vi.mock('electron', () => ({
  app: { getPath: () => h.userData, quit: vi.fn(), relaunch: vi.fn() },
  dialog: {
    showErrorBox: vi.fn(),
    showMessageBox: vi.fn(),
    showMessageBoxSync: vi.fn(() => 1),
  },
  shell: { openPath: vi.fn(async () => h.openPathError), openExternal: vi.fn() },
  BrowserWindow: class {},
  net: {},
}));
vi.mock('./updateHttp', () => ({
  getJson: vi.fn(async (url: string) => (url.endsWith('/releases') ? h.releases : null)),
  downloadToFile: vi.fn(async (_url: string, dest: string) => {
    fs.writeFileSync(dest, 'installeur', { mode: 0o600 });
  }),
}));
vi.mock('./updateIntegrity', async importOriginal => ({
  ...(await importOriginal<typeof import('./updateIntegrity')>()),
  verifyFileSha256: vi.fn(async () => h.verify),
}));
vi.mock('./versionInfo', () => ({
  getVersionInfo: () => ({ version: '3.1.0', build: 2407, date: '', channel: 'dev' }),
}));
vi.mock('./station/closeGuard', () => ({ allowQuit: vi.fn() }));

import { dialog, shell } from 'electron';
import { AutoUpdater } from './autoUpdater';
import { downloadToFile } from './updateHttp';
import { logger } from '../shared/services/logger';
import { writePendingUpdate, ensurePrivateDir } from './pendingUpdate';
import { readUpdaterSettings, writeUpdaterSettings } from './updaterSettings';

const SHA = 'a'.repeat(64);
const release = (build: number, version = '3.2.0') => ({
  name: `Build #${build}`,
  tag_name: `v${version}`,
  prerelease: false,
  body: '',
  html_url: 'https://github.com/BPM-Escrime/BPM-Escrime/releases/tag/x',
  assets: [
    {
      name: 'BPM-Escrime-Setup.exe',
      url: 'https://api.github.com/x',
      size: 10,
      browser_download_url: `https://github.com/BPM-Escrime/BPM-Escrime/releases/download/v${version}/BPM-Escrime-Setup.exe`,
      digest: `sha256:${SHA}`,
    },
  ],
});

const realPlatform = process.platform;
const setPlatform = (value: string) =>
  Object.defineProperty(process, 'platform', { value, configurable: true });

function windowStub() {
  return {
    webContents: { send: vi.fn() },
    setProgressBar: vi.fn(),
    isDestroyed: () => false,
  };
}

/** Laisse les promesses du contrôle (réseau simulé, téléchargement) se résoudre */
const flush = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
const pastStartup = async () => {
  await vi.advanceTimersByTimeAsync(5000);
  await flush();
};

describe('AutoUpdater : mise à jour automatique au démarrage (ADR-0077)', () => {
  let win: ReturnType<typeof windowStub>;
  let updaters: AutoUpdater[];

  const make = (autoCheck = true, autoUpdateOnStart = true) => {
    writeUpdaterSettings(h.userData, {
      autoCheck,
      ...(autoUpdateOnStart ? { autoUpdateOnStart } : {}),
    });
    const u = new AutoUpdater(win as never, { checkInterval: 12 });
    updaters.push(u);
    return u;
  };
  const sent = (channel: string) => win.webContents.send.mock.calls.filter(c => c[0] === channel);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    h.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-autoupd-'));
    h.releases = [release(2500)];
    h.verify = true;
    h.openPathError = '';
    win = windowStub();
    updaters = [];
    setPlatform('win32');
  });

  afterEach(() => {
    for (const u of updaters) u['clearAutoCheck']();
    vi.useRealTimers();
    setPlatform(realPlatform);
    fs.rmSync(h.userData, { recursive: true, force: true });
  });

  it('attente de la version installée : oubliée au démarrage, installeur supprimé', () => {
    const file = path.join(ensurePrivateDir(h.userData), 'setup.exe');
    fs.writeFileSync(file, 'installeur', { mode: 0o600 });
    const pending = { path: file, sha256: SHA, downloadedAt: '' };

    writePendingUpdate(h.userData, { ...pending, version: '3.2.0 (Build #2500)' });
    expect(make().hasPendingUpdate()).toBe(true);

    writePendingUpdate(h.userData, { ...pending, version: '3.1.0 (Build #2407)' });
    expect(make().hasPendingUpdate()).toBe(false);
    expect(fs.existsSync(file)).toBe(false);
  });

  it('Windows, réglage actif : le contrôle de démarrage télécharge et installe, sans fenêtre', async () => {
    make();
    await pastStartup();
    expect(downloadToFile).toHaveBeenCalledTimes(1);
    expect(shell.openPath).toHaveBeenCalledTimes(1);
    expect(win.webContents.send).not.toHaveBeenCalled();
    expect(dialog.showErrorBox).not.toHaveBeenCalled();
    expect(dialog.showMessageBoxSync).not.toHaveBeenCalled();
  });

  it('réglage désactivé : bannière seule, aucun téléchargement', async () => {
    make(true, false);
    await pastStartup();
    expect(downloadToFile).not.toHaveBeenCalled();
    expect(sent('update:available')).toHaveLength(1);
  });

  it('réglage relu à chaque contrôle : activé après la construction, appliqué au démarrage', async () => {
    make(true, false);
    writeUpdaterSettings(h.userData, {
      ...readUpdaterSettings(h.userData),
      autoUpdateOnStart: true,
    });
    await pastStartup();
    expect(downloadToFile).toHaveBeenCalledTimes(1);
  });

  it('contrôle périodique : jamais d’installation', async () => {
    h.releases = [release(2407, '3.1.0')];
    make();
    await pastStartup();
    expect(downloadToFile).not.toHaveBeenCalled();
    h.releases = [release(2500)];
    await vi.advanceTimersByTimeAsync(12 * 60 * 60 * 1000);
    await flush();
    expect(downloadToFile).not.toHaveBeenCalled();
    expect(sent('update:available')).toHaveLength(1);
  });

  it('sans « Vérifier automatiquement » : aucun contrôle de démarrage', async () => {
    make(false, true);
    await pastStartup();
    expect(downloadToFile).not.toHaveBeenCalled();
    expect(win.webContents.send).not.toHaveBeenCalled();
  });

  it('réactiver « Vérifier automatiquement » en cours de session : pas un démarrage', async () => {
    const u = make(false, true);
    u.setAutoCheck(true);
    await pastStartup();
    expect(downloadToFile).not.toHaveBeenCalled();
    expect(sent('update:available')).toHaveLength(1);
  });

  it('retour de canal (dev → stable) : jamais installé sans question', async () => {
    h.releases = [release(2000, '3.0.0')];
    make();
    await pastStartup();
    expect(downloadToFile).not.toHaveBeenCalled();
    expect(sent('update:available')).toHaveLength(1);
  });

  it('hors Windows : réglage sans effet', async () => {
    setPlatform('linux');
    make();
    await pastStartup();
    expect(downloadToFile).not.toHaveBeenCalled();
    expect(sent('update:available')).toHaveLength(1);
  });

  it('empreinte invalide ou installeur refusé : aucune boîte, rien envoyé à la fenêtre', async () => {
    h.verify = false;
    make();
    await pastStartup();
    expect(dialog.showErrorBox).not.toHaveBeenCalled();
    expect(win.webContents.send).not.toHaveBeenCalled();

    vi.clearAllMocks();
    h.verify = true;
    h.openPathError = 'refusé';
    make();
    await pastStartup();
    expect(shell.openPath).toHaveBeenCalled();
    expect(dialog.showMessageBoxSync).not.toHaveBeenCalled();
    expect(dialog.showErrorBox).not.toHaveBeenCalled();
  });

  it('téléchargement en échec : aucune boîte ni erreur envoyée à la fenêtre, trace au journal', async () => {
    vi.mocked(downloadToFile).mockRejectedValueOnce(new Error('réseau coupé'));
    const logged = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    make();
    await pastStartup();
    expect(shell.openPath).not.toHaveBeenCalled();
    expect(win.webContents.send).not.toHaveBeenCalled();
    expect(dialog.showErrorBox).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });

  describe('mise à jour déjà téléchargée', () => {
    const writePending = () => {
      const dir = ensurePrivateDir(h.userData);
      const file = path.join(dir, 'pending.exe');
      fs.writeFileSync(file, 'installeur', { mode: 0o600 });
      writePendingUpdate(h.userData, {
        assetName: 'BPM-Escrime-Setup.exe',
        version: '3.2.0 (Build #2500)',
        path: file,
        sha256: SHA,
        downloadedAt: new Date().toISOString(),
      });
    };

    it('réglage désactivé : elle s’installe quand même (comportement de #2773)', async () => {
      const u = make(true, false);
      writePending();
      await u.checkAndInstallPendingUpdate();
      expect(shell.openPath).toHaveBeenCalledTimes(1);
    });

    it('installeur déjà lancé : le contrôle de démarrage n’en lance pas un second', async () => {
      const u = make();
      writePending();
      await u.checkAndInstallPendingUpdate();
      await pastStartup();
      expect(shell.openPath).toHaveBeenCalledTimes(1);
      expect(downloadToFile).not.toHaveBeenCalled();
    });
  });
});
