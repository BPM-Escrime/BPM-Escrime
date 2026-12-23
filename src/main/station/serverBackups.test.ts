/**
 * Restauration d'une sauvegarde du serveur (docs/adr/0106) : refus, copie de sécurité d'abord,
 * rotation qui épargne la copie choisie, redémarrage, journal, aucun chemin accepté du client.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PRE_RESTORE_BACKUP_DIR,
  PRE_UPDATE_BACKUP_DIR,
  PRE_RESTORE_BACKUP_KEEP,
} from '../autosaveBackup';
import { resolveBackupDir } from '../backupSettings';
import { RestoreCopyError } from '../../database/restoreCopy';
import { logger } from '../../shared/services/logger';
import { createServerBackups, type ServerBackupsDeps } from './serverBackups';

const dirs: string[] = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-srvbak-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  vi.restoreAllMocks();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const UPDATE = 'BPM-Escrime-avant-mise-a-jour-2026-12-20T10-00-00-000Z.bpm';
const RESTORE = (n: number) => `BPM-Escrime-avant-restauration-2026-12-2${n}T10-00-00-000Z.bpm`;

function make(over: Partial<ServerBackupsDeps> = {}, seed: string[] = [UPDATE]) {
  const userData = tmp();
  const documents = path.join(userData, 'Documents');
  const { dir } = resolveBackupDir(userData, documents);
  for (const name of seed) {
    const folder = name.includes('restauration') ? PRE_RESTORE_BACKUP_DIR : PRE_UPDATE_BACKUP_DIR;
    fs.mkdirSync(path.join(dir, folder), { recursive: true });
    fs.writeFileSync(path.join(dir, folder, name), 'BASE');
  }
  const order: string[] = [];
  const restart = vi.fn();
  const db = {
    exportToFile: vi.fn(async (p: string) => {
      order.push('safety');
      fs.writeFileSync(p, 'COURANTE');
    }),
    exportCompetitionToFile: vi.fn(),
    getAllCompetitions: () => [],
    replaceWithPlainCopy: vi.fn((_f: string) => {
      order.push('replace');
    }),
  };
  const deps: ServerBackupsDeps = {
    enabled: true,
    userDataDir: () => userData,
    documentsDir: () => documents,
    db,
    busyReason: () => null,
    sessions: () => [],
    restart,
    defer: fn => fn(),
    now: () => new Date('2026-12-23T12:00:00Z'),
    ...over,
  };
  return { api: createServerBackups(deps), db, order, restart, dir, userData };
}
const refused = async (p: Promise<unknown>) =>
  p.then(
    () => null,
    (e: { code?: string; message?: string }) => e
  );

describe('liste', () => {
  it('copies des deux dossiers, avec leur sorte ; hors image : unavailable', async () => {
    const { api } = make({}, [UPDATE, RESTORE(1)]);
    expect(api.list().map(e => [e.name, e.kind])).toEqual(
      expect.arrayContaining([
        [UPDATE, 'update'],
        [RESTORE(1), 'restore'],
      ])
    );
    const off = make({ enabled: false }).api;
    expect(() => off.list()).toThrow(expect.objectContaining({ code: 'unavailable' }));
    expect(await refused(off.restore(UPDATE))).toMatchObject({ code: 'unavailable' });
  });
});

describe('restauration', () => {
  it('copie de sécurité d’abord, remplacement, journal avec compte, redémarrage', async () => {
    const info = vi.spyOn(logger, 'info');
    const { api, db, order, restart, dir } = make();
    await api.restore(UPDATE, { account: 'admin-1', address: '10.0.0.2' });
    expect(order).toEqual(['safety', 'replace']);
    expect(db.replaceWithPlainCopy).toHaveBeenCalledWith(
      path.join(dir, PRE_UPDATE_BACKUP_DIR, UPDATE)
    );
    // La copie de sécurité est une copie datée de l'état courant, listée ensuite
    expect(api.list().some(e => e.kind === 'restore')).toBe(true);
    expect(restart).toHaveBeenCalledTimes(1);
    const line = info.mock.calls.map(c => String(c[1])).find(l => l.includes('restaurée'));
    expect(line).toContain('compte admin-1');
    expect(line).toContain(UPDATE);
  });

  it('aucun chemin accepté : nom hors liste ou avec chemin → refus, rien touché', async () => {
    const { api, db, restart } = make();
    for (const name of ['../../etc/passwd', `${UPDATE}/..`, '/tmp/x.bpm', 'inconnue.bpm']) {
      expect(await refused(api.restore(name))).toMatchObject({ code: 'restore_refused' });
    }
    expect(db.exportToFile).not.toHaveBeenCalled();
    expect(db.replaceWithPlainCopy).not.toHaveBeenCalled();
    expect(restart).not.toHaveBeenCalled();
  });

  it('épreuve ou serveur distant occupé : refus restore_busy, rien touché', async () => {
    const { api, db, restart } = make({ busyReason: () => 'Une épreuve est ouverte' });
    expect(await refused(api.restore(UPDATE))).toMatchObject({ code: 'restore_busy' });
    expect(db.exportToFile).not.toHaveBeenCalled();
    expect(restart).not.toHaveBeenCalled();
  });

  it('autre session connectée : refus ; la session de l’appelant est exclue', async () => {
    const sessions = [
      { login: 'admin-1', address: '::ffff:10.0.0.2', connectedAt: 1 },
      { login: 'tablette', address: '10.0.0.9', connectedAt: 2 },
    ];
    const busy = make({ sessions: () => sessions });
    expect(
      await refused(busy.api.restore(UPDATE, { account: 'admin-1', address: '10.0.0.2' }))
    ).toMatchObject({
      code: 'restore_busy',
    });
    expect(busy.restart).not.toHaveBeenCalled();
    const alone = make({ sessions: () => [sessions[0]] });
    await alone.api.restore(UPDATE, { account: 'admin-1', address: '10.0.0.2' });
    expect(alone.restart).toHaveBeenCalledTimes(1);
    // Sans identité d'appelant : aucune session n'est exclue
    const anon = make({ sessions: () => [sessions[0]] });
    expect(await refused(anon.api.restore(UPDATE))).toMatchObject({ code: 'restore_busy' });
  });

  it('copie de sécurité impossible : refus, aucun remplacement', async () => {
    const { api, db, restart } = make();
    db.exportToFile.mockRejectedValueOnce(new Error('disque plein'));
    expect(await refused(api.restore(UPDATE))).toMatchObject({ code: 'restore_refused' });
    expect(db.replaceWithPlainCopy).not.toHaveBeenCalled();
    expect(restart).not.toHaveBeenCalled();
  });

  it('copie inutilisable (RestoreCopyError) : refus avec motif, pas de redémarrage', async () => {
    const { api, db, restart } = make();
    db.replaceWithPlainCopy.mockImplementationOnce(() => {
      throw new RestoreCopyError('x', 'newer');
    });
    const e = await refused(api.restore(UPDATE));
    expect(e).toMatchObject({ code: 'restore_refused' });
    expect(e?.message).toContain('plus récente');
    expect(restart).not.toHaveBeenCalled();
  });

  it('échec après fermeture de la base : le service redémarre quand même', async () => {
    const { api, db, restart } = make();
    db.replaceWithPlainCopy.mockImplementationOnce(() => {
      throw new Error('rename impossible');
    });
    expect(await refused(api.restore(UPDATE))).toMatchObject({ code: 'internal' });
    expect(restart).toHaveBeenCalledTimes(1);
  });

  it('rotation après remplacement : garde 3 copies et JAMAIS la copie choisie', async () => {
    const seed = [UPDATE, RESTORE(1), RESTORE(2), RESTORE(3)];
    const { api, dir } = make({}, seed);
    // La plus ancienne copie d'avant restauration est celle qu'on restaure
    await api.restore(RESTORE(1));
    const left = fs.readdirSync(path.join(dir, PRE_RESTORE_BACKUP_DIR));
    expect(left).toContain(RESTORE(1));
    // 3 d'origine + la copie de sécurité = 4 ; la plus ancienne est la choisie : protégée, donc 3 + 1
    expect(left).toHaveLength(PRE_RESTORE_BACKUP_KEEP + 1);
  });

  it('journal : un refus porte le compte auteur, jamais le nom saisi par le client', async () => {
    const warn = vi.spyOn(logger, 'warn');
    const { api } = make();
    await refused(api.restore('evil\nname', { account: 'admin-1', address: null }));
    const lines = warn.mock.calls.map(c => String(c[1]));
    expect(lines.some(l => l.includes('compte admin-1'))).toBe(true);
    expect(lines.join('')).not.toContain('evil');
  });
});
