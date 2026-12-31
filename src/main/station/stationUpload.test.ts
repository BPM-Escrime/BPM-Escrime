/**
 * Envoi HTTP des gros fichiers de la console web (docs/adr/0110) : serveur réel en `--server`,
 * compte admin, cookie de session. Ordre des contrôles, bornes, créneau unique, fichier
 * temporaire, porte commune avec Socket.IO.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { DatabaseManager } from '../../database';
import { hasNodeSqlite } from '../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../shared/types';
import { MAX_DATA_FILE_BYTES } from '../../shared/api/contractFiles';
import { ERRORS } from '../../shared/api/errors';
import { createStationAccounts, type StationAccounts } from '../stationAccounts';
import { STATION_COOKIE } from './stationApi';
import { createStationServer, type StationServer } from './stationServer';
import { UPLOAD_OPERATIONS, UPLOAD_TMP_PREFIX, purgeUploadTemp } from './stationUpload';
import { UPLOAD_OPERATIONS as SHARED_OPERATIONS } from '../../shared/api/upload';
import { contract } from '../../shared/api/contract';

const calls: { name: string; input: Record<string, unknown> }[] = [];
vi.mock('../engine/api/ipcAdapter', async importOriginal => {
  const real = await importOriginal<typeof import('../engine/api/ipcAdapter')>();
  return {
    ...real,
    invokeEnvelope: async (_ctx: unknown, name: string, input: Record<string, unknown>) => {
      calls.push({ name, input });
      return { ok: true, data: { competitionIds: [] } };
    },
  };
});
vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));
vi.mock('electron', () => ({ ipcMain: { handle: vi.fn(), on: vi.fn() } }));

const d = hasNodeSqlite ? describe : describe.skip;
const somePort = () => 20000 + Math.floor(Math.random() * 20000);

let db: DatabaseManager;
let dir: string;
let accounts: StationAccounts;
let station: StationServer;
let at: string;
let cookie: string;
let competitionId: string;

/** Corps d'un envoi : longueur du préambule, préambule JSON, fichier */
const body = (fields: object, file: Buffer, declaredLen?: number): Buffer => {
  const json = Buffer.from(JSON.stringify(fields));
  const head = Buffer.alloc(4);
  head.writeUInt32BE(declaredLen ?? json.length, 0);
  return Buffer.concat([head, json, file]);
};

const post = (
  op: string,
  payload: Buffer | string,
  headers: Record<string, string> = {}
): Promise<{ status: number; json: unknown }> =>
  fetch(`${at}/api/upload/${op}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      origin: at,
      cookie,
      ...headers,
    },
    body: payload as never,
  }).then(async res => ({
    status: res.status,
    json: await res.json().catch(() => null),
  }));

const tmpLeft = () => fs.readdirSync(dir).filter(f => f.startsWith(UPLOAD_TMP_PREFIX));

async function startServer(extra: Partial<Parameters<typeof createStationServer>[0]> = {}) {
  const port = somePort();
  station = createStationServer({
    db,
    userDataDir: () => dir,
    accounts: () => accounts,
    host: '127.0.0.1',
    reserve: new Set<number>(),
    runOverride: { enabled: true, port, useHttps: false },
    ...extra,
  });
  // Port réellement écouté : le demandé peut être pris (port suivant)
  at = (await station.apply()).url!;
}

beforeEach(async () => {
  calls.length = 0;
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  competitionId = db.createCompetition({
    title: 'Salle',
    date: new Date('2026-12-06'),
    weapon: Weapon.SABRE,
    gender: Gender.MALE,
    category: Category.SENIOR,
  }).id;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-upload-'));
  // Base dans `dir` : le fichier temporaire de l'envoi y est écrit (dossier de la base)
  db.setPath(path.join(dir, 'bellepoule.db'));
  accounts = createStationAccounts(() => dir, undefined, { serverMode: true });
  const admin = accounts.create({ login: 'adm', password: 'mot-de-passe-admin-1', role: 'admin' });
  cookie = `${STATION_COOKIE}=${accounts.openSession(admin.id).token}`;
  await startServer();
});

afterEach(async () => {
  await station.stop();
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

d('envoi HTTP des gros fichiers (ADR-0110)', () => {
  it('envoi complet : le fichier arrive intact au moteur, fichier temporaire supprimé', async () => {
    const file = Buffer.alloc(2 * 1024 * 1024, 7); // > 1 Mo : ne passerait pas par Socket.IO
    const res = await post('openCompetitionFile', body({ password: 'x' }, file));
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ ok: true, data: { competitionIds: [] } });
    expect(calls).toHaveLength(1);
    expect(calls[0].name).toBe('openCompetitionFile');
    expect(calls[0].input.password).toBe('x');
    expect(Buffer.from(calls[0].input.content as string, 'base64').equals(file)).toBe(true);
    expect(tmpLeft()).toEqual([]);
  });

  it('épreuve du préambule transmise à la porte : importFencersArchive', async () => {
    const res = await post('importFencersArchive', body({ competitionId }, Buffer.from('zip')));
    expect(res.status).toBe(200);
    expect(calls[0].input.competitionId).toBe(competitionId);
  });

  it('sans session ou session périmée : 401, corps non lu, quel que soit le type', async () => {
    for (const headers of <Record<string, string>[]>[
      { cookie: '' },
      { cookie: `${STATION_COOKIE}=inconnu` },
      { 'content-type': 'application/json', cookie: '' },
    ]) {
      const res = await post('openCompetitionFile', body({}, Buffer.from('x')), headers);
      expect(res.status).toBe(401);
      expect(res.json).toMatchObject({ ok: false, error: { code: 'permission_denied' } });
    }
    expect(calls).toEqual([]);
  });

  it('401 sans lecture du corps : réponse reçue alors que le corps annoncé est énorme', async () => {
    const status = await new Promise<number>((resolve, reject) => {
      const req = http.request(
        `${at}/api/upload/openCompetitionFile`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: at,
            'content-length': String(50 * 1024 * 1024),
          },
        },
        res => {
          res.resume();
          resolve(res.statusCode ?? 0);
          req.destroy();
        }
      );
      req.on('error', e => (req.destroyed ? undefined : reject(e)));
      req.write('{'); // quelques octets seulement
    });
    expect(status).toBe(401);
  });

  it('origine absente ou autre avec cookie valide : 403', async () => {
    const file = Buffer.from('x');
    const none = await fetch(`${at}/api/upload/openCompetitionFile`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', cookie },
      body: body({}, file) as never,
    });
    expect(none.status).toBe(403);
    const other = await post('openCompetitionFile', body({}, file), {
      origin: 'https://evil.example.com',
    });
    expect(other.status).toBe(403);
    expect(calls).toEqual([]);
  });

  it('type autre qu’octet-stream avec session : 415 ; opération hors liste : 404', async () => {
    const res = await post('openCompetitionFile', body({}, Buffer.from('x')), {
      'content-type': 'application/json',
    });
    expect(res.status).toBe(415);
    for (const op of ['listFederalFiles', 'getCompetitionFile', 'importStripDevices', 'nimporte']) {
      const r = await post(op, body({}, Buffer.from('x')));
      expect(r.status).toBe(404);
      expect(r.json).toMatchObject({ ok: false, error: { code: 'unknown_operation' } });
    }
    expect(calls).toEqual([]);
  });

  it('compte sans le droit de l’opération : 403 avant lecture, journal de sécurité', async () => {
    const assistant = accounts.create({
      login: 'ass',
      password: 'mot-de-passe-assistant',
      role: 'assistant',
    });
    const ck = `${STATION_COOKIE}=${accounts.openSession(assistant.id).token}`;
    const res = await post('openCompetitionFile', body({}, Buffer.from('x')), { cookie: ck });
    expect(res.status).toBe(403);
    expect(res.json).toMatchObject({ ok: false, error: { code: 'permission_denied' } });
    expect(calls).toEqual([]);
  });

  it('préambule : longueur > 1 Mio : 413 ; JSON invalide : 400 ; content interdit : 400', async () => {
    const big = await post('openCompetitionFile', body({}, Buffer.from('x'), 2 * 1024 * 1024));
    expect(big.status).toBe(413);
    const bad = Buffer.concat([Buffer.from([0, 0, 0, 3]), Buffer.from('{{{'), Buffer.from('x')]);
    expect((await post('openCompetitionFile', bad)).status).toBe(400);
    const withContent = await post(
      'openCompetitionFile',
      body({ content: 'AAAA' }, Buffer.from('x'))
    );
    expect(withContent.status).toBe(400);
    expect(calls).toEqual([]);
    expect(tmpLeft()).toEqual([]);
  });

  it('corps incomplet ou sans fichier : 400, rien d’exécuté', async () => {
    const res = await post('openCompetitionFile', body({}, Buffer.alloc(0)));
    expect(res.status).toBe(400);
    expect(calls).toEqual([]);
    expect(tmpLeft()).toEqual([]);
  });

  it('un seul envoi à la fois : le deuxième reçoit 429 upload_busy, puis passe', async () => {
    const slow = new Promise<number>((resolve, reject) => {
      const req = http.request(
        `${at}/api/upload/openCompetitionFile`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream', origin: at, cookie },
        },
        res => {
          res.resume();
          res.on('end', () => resolve(res.statusCode ?? 0));
        }
      );
      req.on('error', reject);
      const b = body({}, Buffer.from('lent'));
      req.write(b.subarray(0, 8)); // préambule incomplet : le créneau est pris
      setTimeout(() => req.end(b.subarray(8)), 400);
    });
    await new Promise(r => setTimeout(r, 150));
    const second = await post('openCompetitionFile', body({}, Buffer.from('x')));
    expect(second.status).toBe(429);
    expect(second.json).toMatchObject({ ok: false, error: { code: 'upload_busy' } });
    expect(await slow).toBe(200);
    const third = await post('openCompetitionFile', body({}, Buffer.from('x')));
    expect(third.status).toBe(200);
  });

  it('coupure du client : créneau libéré, fichier temporaire supprimé', async () => {
    await new Promise<void>(resolve => {
      const req = http.request(`${at}/api/upload/openCompetitionFile`, {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream', origin: at, cookie },
      });
      req.on('error', () => resolve());
      req.write(body({}, Buffer.alloc(100_000, 1)).subarray(0, 50_000));
      setTimeout(() => req.destroy(), 100);
    });
    await new Promise(r => setTimeout(r, 200));
    expect(tmpLeft()).toEqual([]);
    expect((await post('openCompetitionFile', body({}, Buffer.from('x')))).status).toBe(200);
  });

  it('compte révoqué pendant l’envoi : refus après lecture, rien d’exécuté', async () => {
    const other = accounts.create({
      login: 'rev',
      password: 'mot-de-passe-revoque',
      role: 'admin',
    });
    const ck = `${STATION_COOKIE}=${accounts.openSession(other.id).token}`;
    const result = new Promise<number>((resolve, reject) => {
      const req = http.request(
        `${at}/api/upload/openCompetitionFile`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/octet-stream', origin: at, cookie: ck },
        },
        res => {
          res.resume();
          res.on('end', () => resolve(res.statusCode ?? 0));
        }
      );
      req.on('error', reject);
      const b = body({}, Buffer.from('fichier'));
      req.write(b.subarray(0, 10));
      setTimeout(() => {
        accounts.remove(other.id);
        req.end(b.subarray(10));
      }, 200);
    });
    expect([401, 403]).toContain(await result);
    expect(calls).toEqual([]);
    expect(tmpLeft()).toEqual([]);
  });
});

d('délais et bornes (ADR-0110 § 6)', () => {
  it('au-delà de la taille annoncée maximale : 413 avant lecture', async () => {
    const status = await new Promise<number>((resolve, reject) => {
      const req = http.request(
        `${at}/api/upload/openCompetitionFile`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/octet-stream',
            origin: at,
            cookie,
            'content-length': String(MAX_DATA_FILE_BYTES + 5 * 1024 * 1024),
          },
        },
        res => {
          res.resume();
          resolve(res.statusCode ?? 0);
          req.destroy();
        }
      );
      req.on('error', e => (req.destroyed ? undefined : reject(e)));
      req.write('x');
    });
    expect(status).toBe(413);
    expect(calls).toEqual([]);
  });
});

d('route : montage et liste (ADR-0110 § 1, § 3, § 7)', () => {
  it('route absente hors --server', async () => {
    await station.stop();
    const port = somePort();
    station = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve: new Set<number>(),
    });
    const { url } = await station.update({ enabled: true, port, useHttps: false });
    const res = await fetch(`${url}/api/upload/openCompetitionFile`, {
      method: 'POST',
      headers: {
        'content-type': 'application/octet-stream',
        origin: url!,
        cookie,
      },
      body: body({}, Buffer.from('x')) as never,
    });
    expect(res.status).toBe(404);
  });

  it('liste fermée : sept opérations, celle du client web est la même', () => {
    expect([...UPLOAD_OPERATIONS].sort()).toEqual([...SHARED_OPERATIONS].sort());
    expect(UPLOAD_OPERATIONS.size).toBe(7);
  });

  it('garde-fou : toute opération de fichier à `content` base64 est servie ou exclue par écrit', () => {
    // Exclues de la route : plusieurs fichiers, petites entrées ou contenu texte
    const EXCLUDED = new Set([
      'listFederalFiles',
      'importArtisticChoreography',
      'importStripDevices',
      // .chore / .bpchoreo : petits fichiers texte, hors route
      'importChoreography',
      // OptionsMouvements.csv : petit fichier texte, hors route
      'importChoreographyVocabulary',
      // .choreg : 256 Ko au plus, hors route (docs/adr/0125 § 7)
      'importRulesProfile',
    ]);
    const withContent = Object.entries(contract)
      .filter(([, def]) => {
        const shape = (def.input as { shape?: Record<string, unknown> }).shape;
        return !!shape && 'content' in shape;
      })
      .map(([name]) => name);
    const served = withContent.filter(n => UPLOAD_OPERATIONS.has(n));
    const rest = withContent.filter(n => !UPLOAD_OPERATIONS.has(n) && !EXCLUDED.has(n));
    // Une opération `content` nouvelle doit être ajoutée à la liste ou à l'exclusion, par écrit
    expect(rest).toEqual([]);
    expect(served.sort()).toEqual([...UPLOAD_OPERATIONS].sort());
  });

  it('purge au démarrage : les .upload-* restants sont supprimés', () => {
    const left = path.join(dir, `${UPLOAD_TMP_PREFIX}123-abc`);
    fs.writeFileSync(left, 'reste');
    purgeUploadTemp(dir);
    expect(fs.existsSync(left)).toBe(false);
  });

  it('code upload_busy du catalogue : conflict', () => {
    expect(ERRORS.upload_busy.category).toBe('conflict');
  });
});
