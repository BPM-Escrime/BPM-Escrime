/**
 * Mise à jour du serveur Pi depuis la console (docs/adr/0095 § 5 et 7) : canal stable seulement,
 * SHA-256 vérifié, sauvegarde avant dépôt, `pending.deb` déposé en dernier, rien installé par le moteur.
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  selectServerUpdatePackage,
  SERVER_UPDATE_DROP,
} from '../../shared/domain/stations/serverUpdate';
import { logger } from '../../shared/services/logger';
import { CommandError } from '../engine/commands/context';
import { createServerUpdate, type ServerUpdateRelease } from './serverUpdate';

const CONTENT = Buffer.from('contenu-du-paquet');
const SHA = crypto.createHash('sha256').update(CONTENT).digest('hex');
const URL =
  'https://github.com/BPM-Escrime/BPM-Escrime/releases/download/v3.2.0/BPM-Escrime-3.2.0-linux-arm64.deb';

const asset = (over: Record<string, unknown> = {}) => ({
  name: 'BPM-Escrime-3.2.0-linux-arm64.deb',
  browser_download_url: URL,
  digest: `sha256:${SHA}`,
  ...over,
});
const release = (over: Partial<ServerUpdateRelease> = {}): ServerUpdateRelease => ({
  tag_name: 'v3.2.0',
  name: 'v3.2.0 Build #2500',
  prerelease: false,
  assets: [asset()],
  ...over,
});

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-srvupd-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function make(
  releases: ServerUpdateRelease[] | null,
  over: Partial<Parameters<typeof createServerUpdate>[0]> = {}
) {
  const calls: string[] = [];
  const update = createServerUpdate({
    enabled: true,
    dir: path.join(dir, 'update'),
    current: () => ({ version: '3.1.0', build: 2475 }),
    releases: async () => releases,
    download: async (url, dest) => {
      calls.push(`download ${url}`);
      fs.writeFileSync(dest, CONTENT);
    },
    backup: async () => {
      calls.push('backup');
    },
    now: () => new Date('2026-12-23T12:00:00Z'),
    ...over,
  });
  return { update, calls, drop: (n: string) => path.join(dir, 'update', n) };
}
const failure = async (p: Promise<unknown>) =>
  p.then(
    () => null,
    (e: unknown) => (e instanceof CommandError ? e.code : 'autre')
  );

describe('choix du paquet (règle pure)', () => {
  it('arm64 .deb avec SHA-256 publié ; rien sinon', () => {
    expect(selectServerUpdatePackage([asset()])?.sha256).toBe(SHA);
    // Nom réellement publié par electron-builder (package.json, artifactName linux)
    expect(
      selectServerUpdatePackage([asset({ name: 'BPM-Escrime-3.0.0-linux-arm64.deb' })])
    ).not.toBeNull();
    expect(
      selectServerUpdatePackage([asset({ name: 'BPM-Escrime-3.0.0-linux-armv7l.deb' })])
    ).toBeNull();
    expect(selectServerUpdatePackage([asset({ digest: null })])).toBeNull();
    expect(selectServerUpdatePackage([asset({ digest: 'sha256:abc' })])).toBeNull();
    expect(
      selectServerUpdatePackage([asset({ name: 'BPM-Escrime-3.2.0-linux-x64.deb' })])
    ).toBeNull();
    expect(
      selectServerUpdatePackage([asset({ name: 'BPM-Escrime-3.2.0-linux-arm64.AppImage' })])
    ).toBeNull();
    expect(selectServerUpdatePackage([asset({ browser_download_url: null })])).toBeNull();
  });
});

describe('getServerUpdate (info)', () => {
  it('version stable plus récente : proposée avec le nom du paquet', async () => {
    const info = await make([release()]).update.info(true);
    expect(info).toMatchObject({
      supported: true,
      channel: 'stable',
      current: { version: '3.1.0', build: 2475 },
      available: { version: '3.2.0', build: 2500, fileName: 'BPM-Escrime-3.2.0-linux-arm64.deb' },
      pending: false,
    });
  });

  it('canal dev jamais proposé : pré-release ignorée', async () => {
    const dev = release({ tag_name: 'v3.3.0-dev.2600', name: 'v3.3.0-dev.2600', prerelease: true });
    expect((await make([dev]).update.info(true)).available).toBeNull();
    expect((await make([dev, release()]).update.info(true)).available?.version).toBe('3.2.0');
  });

  it('release déjà installée ou plus ancienne : aucune mise à jour', async () => {
    const same = release({ tag_name: 'v3.1.0', name: 'v3.1.0 Build #2475' });
    expect((await make([same]).update.info(true)).available).toBeNull();
  });

  it('release sans paquet arm64 vérifiable : refusée, pas ignorée', async () => {
    const code = await failure(
      make([release({ assets: [asset({ digest: null })] })]).update.info(true)
    );
    expect(code).toBe('update_refused');
  });

  it('dépôt injoignable : update_unreachable', async () => {
    expect(await failure(make(null).update.info(true))).toBe('update_unreachable');
  });

  it('sans check : version installée seulement, aucune requête réseau (pas de vérification en tâche de fond)', async () => {
    const releases = vi.fn(async () => [release()]);
    const { update } = make([release()], { releases });
    expect(await update.info()).toMatchObject({ supported: true, available: null });
    expect(releases).not.toHaveBeenCalled();
  });

  it('dépôt injoignable : journalisé', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    try {
      await failure(make(null).update.info(true));
      expect(warn).toHaveBeenCalledWith(expect.anything(), expect.stringContaining('injoignable'));
    } finally {
      warn.mockRestore();
    }
  });

  it('hors image : non pris en charge, aucune requête réseau', async () => {
    const releases = vi.fn(async () => [release()]);
    const { update } = make([release()], { enabled: false, releases });
    expect(await update.info(true)).toMatchObject({ supported: false, available: null });
    expect(releases).not.toHaveBeenCalled();
    expect(await failure(update.install())).toBe('unavailable');
  });
});

describe('installServerUpdate : dépôt pour l’assistant root', () => {
  it('télécharge, vérifie, sauvegarde, puis dépose pending.deb en dernier', async () => {
    const { update, calls, drop } = make([release()]);
    const order: string[] = [];
    const realRename = fs.renameSync;
    const spy = vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
      order.push(
        `rename ${path.basename(String(to))} (sha:${fs.existsSync(drop(SERVER_UPDATE_DROP.sha256))} backup:${fs.existsSync(drop(SERVER_UPDATE_DROP.backup))})`
      );
      realRename(from, to);
    });
    try {
      const result = await update.install();
      expect(result).toEqual({ version: '3.2.0', build: 2500 });
    } finally {
      spy.mockRestore();
    }
    expect(calls).toEqual([`download ${URL}`, 'backup']);
    expect(order).toEqual(['rename pending.deb (sha:true backup:true)']);
    expect(fs.readFileSync(drop('pending.deb'))).toEqual(CONTENT);
    expect(fs.readFileSync(drop('pending.deb.sha256'), 'utf8')).toBe(`${SHA}  pending.deb\n`);
    expect(fs.readFileSync(drop('pending.backup'), 'utf8')).toBe(
      '2026-12-23T12:00:00.000Z inconnu\n'
    );
    expect(fs.existsSync(drop('download.tmp'))).toBe(false);
  });

  it('compte auteur : écrit dans le marqueur et au journal ordinaire, identifiants seulement (ADR-0096 § 5)', async () => {
    const info = vi.spyOn(logger, 'info').mockImplementation(() => undefined);
    try {
      const { update, drop } = make([release()]);
      await update.install('compte-12');
      expect(fs.readFileSync(drop('pending.backup'), 'utf8')).toBe(
        '2026-12-23T12:00:00.000Z compte-12\n'
      );
      expect(info).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('préparée par le compte compte-12')
      );
    } finally {
      info.mockRestore();
    }
  });

  it('compte au format douteux : « inconnu » (aucun texte libre dans le marqueur)', async () => {
    const { update, drop } = make([release()]);
    await update.install('x y;rm');
    expect(fs.readFileSync(drop('pending.backup'), 'utf8')).toContain(' inconnu\n');
  });

  it('refus : le compte auteur est au journal', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    try {
      const bad = release({ assets: [asset({ digest: `sha256:${'0'.repeat(64)}` })] });
      await failure(make([bad]).update.install('compte-12'));
      expect(warn).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('refusée (compte compte-12)')
      );
    } finally {
      warn.mockRestore();
    }
  });

  it('SHA-256 incorrect : rien déposé, sauvegarde non lancée', async () => {
    const bad = release({ assets: [asset({ digest: `sha256:${'0'.repeat(64)}` })] });
    const { update, calls, drop } = make([bad]);
    expect(await failure(update.install())).toBe('update_refused');
    expect(calls).toEqual([`download ${URL}`]);
    expect(fs.readdirSync(path.join(dir, 'update'))).toEqual([]);
    expect(fs.existsSync(drop('pending.deb'))).toBe(false);
  });

  it('sauvegarde en échec : rien déposé', async () => {
    const { update } = make([release()], {
      backup: async () => {
        throw new Error('disque plein');
      },
    });
    expect(await failure(update.install())).toBe('update_refused');
    expect(fs.readdirSync(path.join(dir, 'update'))).toEqual([]);
  });

  it('URL hors liste de confiance : refusée avant tout téléchargement', async () => {
    const evil = release({
      assets: [asset({ browser_download_url: 'https://exemple.test/bpm_arm64.deb' })],
    });
    const download = vi.fn();
    const { update } = make([evil], { download });
    expect(await failure(update.install())).toBe('update_refused');
    expect(download).not.toHaveBeenCalled();
  });

  it('téléchargement en échec : rien déposé', async () => {
    const { update } = make([release()], {
      download: async () => {
        throw new Error('réseau');
      },
    });
    expect(await failure(update.install())).toBe('update_refused');
    expect(fs.readdirSync(path.join(dir, 'update'))).toEqual([]);
  });

  it('aucune mise à jour : update_none', async () => {
    const same = release({ tag_name: 'v3.1.0', name: 'v3.1.0 Build #2475' });
    expect(await failure(make([same]).update.install())).toBe('update_none');
  });

  it('dépôt déjà occupé par une mise à jour en cours : refusé, rien écrasé', async () => {
    const { update, drop } = make([release()]);
    fs.mkdirSync(path.join(dir, 'update'), { recursive: true });
    fs.writeFileSync(drop('pending.deb'), 'autre');
    expect(await failure(update.install())).toBe('update_refused');
    expect(fs.readFileSync(drop('pending.deb'), 'utf8')).toBe('autre');
  });

  it('le moteur n’installe rien : aucun appel de dpkg, systemctl ni processus', () => {
    const src = fs.readFileSync(path.resolve(__dirname, 'serverUpdate.ts'), 'utf8');
    expect(src).not.toMatch(/child_process|spawn|exec\(|dpkg|systemctl|sudo/);
  });
});
