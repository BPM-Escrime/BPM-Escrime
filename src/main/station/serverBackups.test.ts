/**
 * Restauration d'une sauvegarde du serveur (docs/adr/0106) : refus, copie de sécurité d'abord,
 * rotation qui épargne la copie choisie, redémarrage, journal, aucun chemin accepté du client.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PRE_RESTORE_BACKUP_DIR,
  MANUAL_BACKUP_DIR,
  MANUAL_BACKUP_KEEP,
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
    saveAsync: vi.fn(async () => {}),
  };
  const deps: ServerBackupsDeps = {
    enabled: true,
    userDataDir: () => userData,
    documentsDir: () => documents,
    db,
    busyReason: () => null,
    sessions: () => [],
    dbSize: () => 100,
    freeBytes: () => 1_000_000,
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
    await api.restore(UPDATE, { account: 'acc-admin', sessionId: 'sess-1' });
    expect(order).toEqual(['safety', 'replace']);
    expect(db.replaceWithPlainCopy).toHaveBeenCalledWith(
      path.join(dir, PRE_UPDATE_BACKUP_DIR, UPDATE)
    );
    // La copie de sécurité est une copie datée de l'état courant, listée ensuite
    expect(api.list().some(e => e.kind === 'restore')).toBe(true);
    expect(restart).toHaveBeenCalledTimes(1);
    const line = info.mock.calls.map(c => String(c[1])).find(l => l.includes('restaurée'));
    expect(line).toContain('compte acc-admin');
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

  it('autre session connectée : refus ; la session de l’appelant (par son identifiant de session) est exclue', async () => {
    const mine = { login: 'admin', address: '10.0.0.2', connectedAt: 1, sessionId: 'sess-1' };
    const tablet = { login: 'tablette', address: '10.0.0.9', connectedAt: 2, sessionId: 'sess-2' };
    const caller = { account: 'acc-admin', sessionId: 'sess-1' };
    const busy = make({ sessions: () => [mine, tablet] });
    expect(await refused(busy.api.restore(UPDATE, caller))).toMatchObject({ code: 'restore_busy' });
    expect(busy.restart).not.toHaveBeenCalled();
    // Seule la session appelante : restauration permise (login ≠ compte : on compare les sessions)
    const alone = make({ sessions: () => [mine] });
    await alone.api.restore(UPDATE, caller);
    expect(alone.restart).toHaveBeenCalledTimes(1);
    // Même compte, même adresse, autre navigateur : c'est une AUTRE session, donc refus
    const twin = { ...mine, sessionId: 'sess-9' };
    const two = make({ sessions: () => [mine, twin] });
    expect(await refused(two.api.restore(UPDATE, caller))).toMatchObject({ code: 'restore_busy' });
    // Sans identité d'appelant : aucune session n'est exclue
    const anon = make({ sessions: () => [mine] });
    expect(await refused(anon.api.restore(UPDATE))).toMatchObject({ code: 'restore_busy' });
  });

  it('session ou épreuve apparue pendant la copie de sécurité : recontrôlée avant de remplacer', async () => {
    let calls = 0;
    const { api, db, restart } = make({
      busyReason: () => (++calls > 1 ? 'Une épreuve vient d’être ouverte' : null),
    });
    expect(await refused(api.restore(UPDATE))).toMatchObject({ code: 'restore_busy' });
    expect(db.exportToFile).toHaveBeenCalledTimes(1);
    expect(db.replaceWithPlainCopy).not.toHaveBeenCalled();
    expect(restart).not.toHaveBeenCalled();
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

  it('hors image : refus journalisé avec le compte, sans le nom saisi', async () => {
    const warn = vi.spyOn(logger, 'warn');
    const off = make({ enabled: false }).api;
    await refused(off.restore('evil\nname', { account: 'acc-admin', sessionId: null }));
    const line = warn.mock.calls.map(c => String(c[1])).find(l => l.includes('hors image')) ?? '';
    expect(line).toContain('compte acc-admin');
    expect(line).not.toContain('evil');
  });

  it('échec après fermeture de la base : le service redémarre quand même', async () => {
    const { api, db, restart } = make();
    db.replaceWithPlainCopy.mockImplementationOnce(() => {
      throw new Error('rename impossible');
    });
    const error = vi.spyOn(logger, 'error');
    expect(
      await refused(api.restore(UPDATE, { account: 'acc-admin', sessionId: 'sess-1' }))
    ).toMatchObject({ code: 'internal' });
    expect(restart).toHaveBeenCalledTimes(1);
    // Échec du remplacement journalisé : compte auteur et nom de la copie (ADR-0106 § 6)
    const line =
      error.mock.calls.map(c => String(c[1])).find(l => l.includes('remplacement')) ?? '';
    expect(line).toContain('compte acc-admin');
    expect(line).toContain(UPDATE);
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

  it('journal : un refus porte le compte et le nom de la copie trouvée dans la liste', async () => {
    const warn = vi.spyOn(logger, 'warn');
    const { api } = make({ busyReason: () => 'épreuve ouverte' });
    await refused(api.restore(UPDATE, { account: 'acc-admin', sessionId: 'sess-1' }));
    const line = warn.mock.calls.map(c => String(c[1])).find(l => l.includes('refusée')) ?? '';
    expect(line).toContain('compte acc-admin');
    expect(line).toContain(UPDATE);
  });

  it('rotation aussi après un refus de copie inutilisable : jamais plus de 3 copies de sécurité', async () => {
    const seed = [UPDATE, RESTORE(1), RESTORE(2), RESTORE(3)];
    const { api, db, dir } = make({}, seed);
    db.replaceWithPlainCopy.mockImplementationOnce(() => {
      throw new RestoreCopyError('x', 'unreadable');
    });
    await refused(api.restore(UPDATE));
    const left = fs.readdirSync(path.join(dir, PRE_RESTORE_BACKUP_DIR));
    expect(left).toHaveLength(PRE_RESTORE_BACKUP_KEEP);
  });

  it('comptes du poste non touchés par une restauration', async () => {
    const { api, userData } = make();
    const accounts = path.join(userData, 'station-accounts.json');
    fs.writeFileSync(accounts, '{"comptes":1}');
    await api.restore(UPDATE);
    expect(fs.readFileSync(accounts, 'utf8')).toBe('{"comptes":1}');
  });

  it('journal : un refus porte le compte auteur, jamais le nom saisi par le client', async () => {
    const warn = vi.spyOn(logger, 'warn');
    const { api } = make();
    await refused(api.restore('evil\nname', { account: 'acc-admin', sessionId: null }));
    const lines = warn.mock.calls.map(c => String(c[1]));
    expect(lines.some(l => l.includes('compte acc-admin'))).toBe(true);
    expect(lines.join('')).not.toContain('evil');
  });
});

describe('sauvegarde à la demande (ADR-0107)', () => {
  const CALLER = { account: 'acc-admin', sessionId: 'sess-1' };
  const MANUAL = (n: number) =>
    `BPM-Escrime-a-la-demande-2026-12-${String(n).padStart(2, '0')}T10-00-00-000Z.bpm`;

  it('copie datée dans a-la-demande/, nom retourné, relue par la liste avec kind manual', async () => {
    const { api, dir } = make();
    const { name } = await api.create(CALLER);
    expect(name).toMatch(/^BPM-Escrime-a-la-demande-.*\.bpm$/);
    expect(fs.readFileSync(path.join(dir, MANUAL_BACKUP_DIR, name), 'utf8')).toBe('COURANTE');
    expect(api.list().find(e => e.name === name)).toMatchObject({ kind: 'manual' });
    expect(fs.readdirSync(path.join(dir, MANUAL_BACKUP_DIR)).some(n => n.endsWith('.tmp'))).toBe(
      false
    );
  });

  it('sans refus si le serveur est utilisé : épreuve ouverte, autre session', async () => {
    const other = { login: 'tablette', address: '10.0.0.9', connectedAt: 1, sessionId: 'sess-2' };
    const { api } = make({ busyReason: () => 'épreuve ouverte', sessions: () => [other] });
    await expect(api.create(CALLER)).resolves.toMatchObject({ name: expect.any(String) });
  });

  it('rotation : 10 gardées et JAMAIS la copie créée, même horloge reculée', async () => {
    const seed = Array.from({ length: 10 }, (_, i) => MANUAL(10 + i));
    const { api, dir } = make({ now: () => new Date('2026-01-01T00:00:00Z') }, []);
    fs.mkdirSync(path.join(dir, MANUAL_BACKUP_DIR), { recursive: true });
    for (const n of seed) fs.writeFileSync(path.join(dir, MANUAL_BACKUP_DIR, n), 'X');
    const { name } = await api.create(CALLER);
    const left = fs.readdirSync(path.join(dir, MANUAL_BACKUP_DIR));
    expect(left).toHaveLength(MANUAL_BACKUP_KEEP);
    expect(left).toContain(name);
  });

  it('espace insuffisant (moins de 3 fois la base) ou mesure indisponible : backup_no_space, aucune copie', async () => {
    for (const freeBytes of [299, null]) {
      const { api, db, dir } = make({ freeBytes: () => freeBytes });
      const err = await refused(api.create(CALLER));
      expect(err).toMatchObject({ code: 'backup_no_space' });
      expect(db.exportToFile).not.toHaveBeenCalled();
      expect(fs.readdirSync(path.join(dir, MANUAL_BACKUP_DIR))).toEqual([]);
    }
    // exactement 3 fois : accepté
    const ok = make({ freeBytes: () => 300 });
    await expect(ok.api.create(CALLER)).resolves.toBeDefined();
  });

  it('échec d’écriture : write_failed, aucun fichier partiel, message brut jamais transmis', async () => {
    const { api, db, dir } = make();
    db.exportToFile.mockImplementationOnce(async (p: string) => {
      fs.writeFileSync(p, 'PARTIEL');
      throw new Error('disque plein /secret/chemin');
    });
    const err = await refused(api.create(CALLER));
    expect(err).toMatchObject({ code: 'write_failed' });
    expect(err?.message).not.toContain('/secret');
    expect(fs.readdirSync(path.join(dir, MANUAL_BACKUP_DIR))).toEqual([]);
  });

  it('hors image : unavailable, refus journalisé avec le compte seul', async () => {
    const warn = vi.spyOn(logger, 'warn');
    const { api } = make({ enabled: false });
    expect(await refused(api.create(CALLER))).toMatchObject({ code: 'unavailable' });
    const line = warn.mock.calls.map(c => String(c[1])).find(l => l.includes('hors image')) ?? '';
    expect(line).toContain('compte acc-admin');
  });

  it('rotation : les plus anciennes sont retirées, les 10 plus récentes gardées (horloge normale)', async () => {
    const { api, dir } = make({}, []);
    fs.mkdirSync(path.join(dir, MANUAL_BACKUP_DIR), { recursive: true });
    for (let i = 1; i <= 10; i++)
      fs.writeFileSync(path.join(dir, MANUAL_BACKUP_DIR, MANUAL(i)), 'X');
    const { name } = await api.create(CALLER);
    const left = fs.readdirSync(path.join(dir, MANUAL_BACKUP_DIR));
    expect(left).toHaveLength(MANUAL_BACKUP_KEEP);
    expect(left).toContain(name);
    expect(left).not.toContain(MANUAL(1));
    expect(left).toContain(MANUAL(10));
  });

  it('espace mesuré sur le dossier de sauvegarde, créé avant la mesure ; saveAsync avant l’export', async () => {
    const seen: { dir: string; existed: boolean }[] = [];
    const { api, db, dir } = make(
      {
        freeBytes: d => {
          seen.push({ dir: d, existed: fs.existsSync(d) });
          return 1_000_000;
        },
      },
      []
    );
    const calls: string[] = [];
    db.saveAsync.mockImplementation(async () => void calls.push('save'));
    db.exportToFile.mockImplementation(async (p: string) => {
      calls.push('export');
      fs.writeFileSync(p, 'COURANTE');
    });
    await api.create(CALLER);
    expect(seen).toEqual([{ dir: path.join(dir, MANUAL_BACKUP_DIR), existed: true }]);
    expect(calls).toEqual(['save', 'export']);
  });

  it('dossier impossible à créer : write_failed, journalisé avec le compte, sans chemin', async () => {
    const error = vi.spyOn(logger, 'error');
    const { api, userData } = make({}, []);
    // Un fichier à la place du dossier de sauvegarde : mkdir échoue
    fs.rmSync(path.join(userData, 'Documents'), { recursive: true, force: true });
    fs.writeFileSync(path.join(userData, 'Documents'), 'fichier');
    const err = await refused(api.create(CALLER));
    expect(err).toMatchObject({ code: 'write_failed' });
    const line =
      error.mock.calls.map(c => String(c[1])).find(l => l.includes('[Sauvegarde]')) ?? '';
    expect(line).toContain('compte acc-admin');
    expect(line).not.toContain(userData);
  });

  it('refus et échec journalisés avec le compte (sans copie : compte seul)', async () => {
    const warn = vi.spyOn(logger, 'warn');
    const space = make({ freeBytes: () => 1 });
    await refused(space.api.create(CALLER));
    const line =
      warn.mock.calls.map(c => String(c[1])).find(l => l.includes('Espace disque')) ?? '';
    expect(line).toContain('compte acc-admin');
    expect(line).not.toContain('BPM-Escrime-a-la-demande');
  });

  it('rotation en échec : la copie écrite reste, la création réussit', async () => {
    const { api, dir } = make({}, []);
    const real = fs.readdirSync;
    let thrown = 0;
    vi.spyOn(fs, 'readdirSync').mockImplementation(((p: fs.PathLike, ...r: unknown[]) => {
      if (
        String(p).endsWith(MANUAL_BACKUP_DIR) &&
        new Error().stack?.includes('pruneDatedBackups')
      ) {
        thrown++;
        throw new Error('rotation impossible');
      }
      return (real as (...a: unknown[]) => unknown)(p, ...r);
    }) as typeof fs.readdirSync);
    const { name } = await api.create(CALLER);
    expect(thrown).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(dir, MANUAL_BACKUP_DIR, name))).toBe(true);
  });

  it('jamais en même temps qu’une restauration, dans les deux sens (restore_busy)', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>(r => (release = r));
    const { api, db } = make();
    db.exportToFile.mockImplementationOnce(async (p: string) => {
      await gate;
      fs.writeFileSync(p, 'COURANTE');
    });
    const restoring = api.restore(UPDATE, CALLER);
    await new Promise(r => setTimeout(r, 10));
    expect(await refused(api.create(CALLER))).toMatchObject({ code: 'restore_busy' });
    release();
    await restoring;
    // Création en cours : la restauration est refusée
    let release2: () => void = () => {};
    const gate2 = new Promise<void>(r => (release2 = r));
    const second = make();
    second.db.exportToFile.mockImplementationOnce(async (p: string) => {
      await gate2;
      fs.writeFileSync(p, 'COURANTE');
    });
    const creating = second.api.create(CALLER);
    await new Promise(r => setTimeout(r, 10));
    expect(await refused(second.api.restore(UPDATE, CALLER))).toMatchObject({
      code: 'restore_busy',
    });
    release2();
    await creating;
  });

  it('journal : compte auteur et nom de la copie, identifiants seulement', async () => {
    const info = vi.spyOn(logger, 'info');
    const { api } = make();
    const { name } = await api.create(CALLER);
    const line = info.mock.calls.map(c => String(c[1])).find(l => l.includes('[Sauvegarde]')) ?? '';
    expect(line).toContain('compte acc-admin');
    expect(line).toContain(name);
  });

  it('une copie à la demande se restaure comme les autres (nom relu dans la liste)', async () => {
    const { api, db, restart } = make();
    const { name } = await api.create(CALLER);
    await api.restore(name, CALLER);
    expect(db.replaceWithPlainCopy).toHaveBeenCalledTimes(1);
    expect(String(db.replaceWithPlainCopy.mock.calls[0][0])).toContain(name);
    expect(restart).toHaveBeenCalledTimes(1);
  });
});

describe('câblage du processus (ADR-0106 § 5)', () => {
  const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '../../..', p), 'utf8');

  it('sortie à code non nul, relancée par le service (Restart=on-failure)', () => {
    expect(read('src/main/main.ts')).toContain('restart: () => app.exit(75)');
    expect(read('src/main/stationPort.ts')).toContain('process.exit(75)');
    expect(read('packaging/pi/systemd/bpm-escrime-server.service')).toContain('Restart=on-failure');
  });

  it('serveur distant actif (épreuve, entraînement) : refus câblé sur le registre', () => {
    expect(read('src/main/main.ts')).toContain('remoteServerActive: () => remoteServers.size > 0');
    expect(read('src/main/stationPort.ts')).toContain('opts.remoteServerActive?.()');
  });

  it('mise à jour en attente : contrôle relié à updatePending', () => {
    expect(read('src/main/stationPort.ts')).toContain('updatePending(process.env)');
  });

  it('espace et taille de la base : reliés à measureDisk et à la base du poste', () => {
    const src = read('src/main/stationPort.ts');
    expect(src).toContain('freeBytes: dir => measureDisk(dir)?.freeBytes ?? null');
    expect(src).toContain("path.join(opts.userDataDir(), 'bellepoule.db')");
    expect(src).toContain('`${file}-wal`'); // base et journal WAL comptés
  });

  it('sessions connectées : contrôle relié à la liste des sessions du serveur web', () => {
    expect(read('src/main/stationPort.ts')).toContain('opts.server?.sessions?.()');
  });

  it('épreuve ouverte ou servie : contrôle relié à isCompetitionBusy', () => {
    expect(read('src/main/stationPort.ts')).toContain(
      'opts.db.getAllCompetitions().some(c => opts.isCompetitionBusy(c.id))'
    );
  });
});
