/**
 * Route d'envoi HTTP (docs/adr/0110) montée seule sur Express, bornes réduites : délais, tailles,
 * fichier temporaire, disque plein, porte complète, compte modifié pendant l'envoi, auteur.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { ApiError } from '../../shared/api/client';
import { createStationAccounts, type StationAccounts } from '../stationAccounts';
import { STATION_COOKIE, StationApiAccess } from './stationApi';
import { UPLOAD_TMP_PREFIX } from './stationUpload';

const seen: { name: string; input: Record<string, unknown>; author?: string; files: string[] }[] =
  [];
let tmpDirForSpy = '';
let execDelay = 0;
let refuseAt: 'scope' | 'lease' | null = null;
const outputs: string[] = [];

vi.mock('../engine/api/ipcAdapter', async importOriginal => {
  const real = await importOriginal<typeof import('../engine/api/ipcAdapter')>();
  return {
    ...real,
    invokeEnvelope: async (
      ctx: { actor?: { author?: string } },
      name: string,
      input: Record<string, unknown>
    ) => {
      seen.push({
        name,
        input,
        author: ctx.actor?.author,
        files: fs.readdirSync(tmpDirForSpy).filter(f => f.startsWith('.upload-')),
      });
      if (execDelay) await new Promise(r => setTimeout(r, execDelay));
      return { ok: true, data: { n: (input.content as string).length } };
    },
  };
});
vi.mock('../engine/api/wsAdapter', async importOriginal => {
  const real = await importOriginal<typeof import('../engine/api/wsAdapter')>();
  return {
    ...real,
    accountGate: (...args: Parameters<typeof real.accountGate>) => {
      const input = args[4] as { competitionId?: string } | undefined;
      if (refuseAt && input?.competitionId === 'hors') {
        return {
          refusal: new ApiError(refuseAt === 'scope' ? 'scope_denied' : 'lease_required', 'refus'),
          ctx: args[1],
        };
      }
      return real.accountGate(...args);
    },
    accountOutput: (...args: Parameters<typeof real.accountOutput>) => {
      outputs.push(String(args[0]));
      return real.accountOutput(...args);
    },
  };
});
vi.mock('electron', () => ({ ipcMain: { handle: vi.fn(), on: vi.fn() } }));

let dir: string;
let accounts: StationAccounts;
let server: http.Server;
let at: string;
let cookie: string;
let adminId: string;
const audit = vi.fn();

const body = (fields: object, file: Buffer): Buffer => {
  const json = Buffer.from(JSON.stringify(fields));
  const head = Buffer.alloc(4);
  head.writeUInt32BE(json.length, 0);
  return Buffer.concat([head, json, file]);
};

async function start(limits: Parameters<StationApiAccess['registerUpload']>[4] = {}) {
  const app = express();
  const access = new StationApiAccess(() => accounts);
  access.registerUpload(
    app,
    {
      db: {} as never,
      emitChange: () => undefined,
      station: { audit: { record: audit } } as never,
    },
    dir,
    undefined,
    limits
  );
  server = http.createServer(app);
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const send = (
  op: string,
  parts: Buffer[],
  opts: { gapMs?: number; headers?: Record<string, string> } = {}
): Promise<{ status: number; json: any }> =>
  new Promise((resolve, reject) => {
    const req = http.request(
      `${at}/api/upload/${op}`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/octet-stream',
          origin: at,
          cookie,
          ...opts.headers,
        },
      },
      res => {
        const chunks: Buffer[] = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            json: JSON.parse(Buffer.concat(chunks).toString() || 'null'),
          })
        );
      }
    );
    req.on('error', reject);
    (async () => {
      for (const part of parts) {
        req.write(part);
        if (opts.gapMs) await new Promise(r => setTimeout(r, opts.gapMs));
      }
      req.end();
    })().catch(reject);
  });

/** Réponse reçue alors que le corps n'est pas terminé : prouve qu'il n'a pas été attendu */
const earlyStatus = (
  op: string,
  firstBytes: Buffer,
  headers: Record<string, string> = {}
): Promise<number> =>
  new Promise((resolve, reject) => {
    const req = http.request(
      `${at}/api/upload/${op}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream', origin: at, cookie, ...headers },
      },
      res => {
        res.resume();
        resolve(res.statusCode ?? 0);
        req.destroy();
      }
    );
    req.on('error', e => (req.destroyed ? undefined : reject(e)));
    req.write(firstBytes); // jamais terminé
  });

const tmpLeft = () => fs.readdirSync(dir).filter(f => f.startsWith(UPLOAD_TMP_PREFIX));

beforeEach(() => {
  seen.length = 0;
  outputs.length = 0;
  audit.mockClear();
  execDelay = 0;
  refuseAt = null;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-upload-route-'));
  tmpDirForSpy = dir;
  accounts = createStationAccounts(() => dir, undefined, { serverMode: true });
  const admin = accounts.create({ login: 'adm', password: 'mot-de-passe-admin-1', role: 'admin' });
  adminId = admin.id;
  cookie = `${STATION_COOKIE}=${accounts.openSession(admin.id).token}`;
});

afterEach(async () => {
  await new Promise(r => server.close(r));
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('route d’envoi : bornes et délais (ADR-0110 § 6, § 7)', () => {
  it('fichier temporaire : nom .upload-<aléa> dans le dossier des données, mode 0600, supprimé', async () => {
    await start();
    // Le moteur est appelé pendant que le fichier existe encore
    const res = await send('openCompetitionFile', [body({}, Buffer.from('abc'))]);
    expect(res.status).toBe(200);
    expect(seen[0].files).toHaveLength(1);
    expect(seen[0].files[0]).toMatch(/^\.upload-\d+-[a-z0-9]+$/);
    expect(tmpLeft()).toEqual([]);
  });

  it('droits 0600 du fichier temporaire pendant l’envoi', async () => {
    await start();
    const b = body({}, Buffer.alloc(100, 1));
    const pending = send('openCompetitionFile', [b.subarray(0, 10), b.subarray(10)], {
      gapMs: 500,
    });
    // Le corps n'est pas terminé : on lit le mode du fichier en cours d'écriture
    await new Promise(r => setTimeout(r, 250));
    const f = tmpLeft()[0];
    expect(f).toBeDefined();
    expect(fs.statSync(path.join(dir, f)).mode & 0o777).toBe(0o600);
    await pending;
  });

  it('corps compté en lecture : 413 au-delà, fichier temporaire supprimé, rien d’exécuté', async () => {
    await start({ maxFileBytes: 1000 });
    const res = await send('openCompetitionFile', [body({}, Buffer.alloc(900)), Buffer.alloc(900)]);
    expect(res.status).toBe(413);
    await new Promise(r => setTimeout(r, 100));
    expect(tmpLeft()).toEqual([]);
    expect(seen).toEqual([]);
  });

  it('ZIP au-delà de la borne d’archive : invalid_file ; un .bpm de même taille passe', async () => {
    await start({ maxArchiveBytes: 1000 });
    const zip = await send('importFencerPhotos', [
      body({ competitionId: 'c' }, Buffer.alloc(1500)),
    ]);
    expect(zip.status).toBe(413);
    expect(zip.json).toMatchObject({ ok: false, error: { code: 'invalid_file' } });
    const bpm = await send('openCompetitionFile', [body({}, Buffer.alloc(1500))]);
    expect(bpm.status).toBe(200);
  });

  it('inactivité : coupé en 408 enveloppé, créneau libéré, fichier supprimé', async () => {
    await start({ idleMs: 150 });
    const res = await send('openCompetitionFile', [body({}, Buffer.alloc(10)).subarray(0, 12)], {
      gapMs: 600,
    }).catch(e => e);
    // Le client peut voir la réponse 408 ou la connexion fermée ; dans les deux cas, plus rien ne reste
    expect(res).not.toBeInstanceOf(Error);
    expect(res.status).toBe(408);
    expect(res.json).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
    await new Promise(r => setTimeout(r, 100));
    expect(tmpLeft()).toEqual([]);
    expect(seen).toEqual([]);
    expect((await send('openCompetitionFile', [body({}, Buffer.from('x'))])).status).toBe(200);
  });

  it('durée maximale : coupé en 408 même si des octets arrivent', async () => {
    await start({ totalMs: 300, idleMs: 5000 });
    const parts = [body({}, Buffer.alloc(10)).subarray(0, 12)];
    for (let i = 0; i < 20; i++) parts.push(Buffer.from('x'));
    const res = await send('openCompetitionFile', parts, { gapMs: 100 }).catch(e => e);
    expect(res).not.toBeInstanceOf(Error);
    expect(res.status).toBe(408);
    expect(res.json).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
    await new Promise(r => setTimeout(r, 100));
    expect(tmpLeft()).toEqual([]);
    expect(seen).toEqual([]);
  });

  it('les délais de l’envoi ne coupent pas une exécution longue', async () => {
    await start({ idleMs: 100, totalMs: 200 });
    execDelay = 600;
    const res = await send('openCompetitionFile', [body({}, Buffer.from('abc'))]);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ ok: true });
  });

  it('disque plein : write_failed, moteur jamais appelé sur un fichier tronqué', async () => {
    await start();
    const real = fs.createWriteStream;
    const spy = vi.spyOn(fs, 'createWriteStream').mockImplementation(((p: fs.PathLike, o?: any) => {
      if (String(p).includes(UPLOAD_TMP_PREFIX)) {
        const w = real('/dev/full');
        // Même forme d'erreur qu'un disque plein : ENOSPC
        return w;
      }
      return real(p, o);
    }) as never);
    try {
      const res = await send('openCompetitionFile', [body({}, Buffer.alloc(50_000, 3))]);
      expect(res.status).toBe(500);
      expect(res.json).toMatchObject({ ok: false, error: { code: 'write_failed' } });
      await new Promise(r => setTimeout(r, 200));
      expect(seen).toEqual([]);
      expect(tmpLeft()).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('route d’envoi : porte, compte et auteur (ADR-0110 § 4, § 5)', () => {
  it('porte complète : scope_denied et lease_required avant la lecture du fichier', async () => {
    await start();
    for (const kind of ['scope', 'lease'] as const) {
      refuseAt = kind;
      const res = await send('importFencersArchive', [
        body({ competitionId: 'hors' }, Buffer.alloc(100)),
      ]);
      expect(res.status).toBe(403);
      expect(res.json).toMatchObject({
        ok: false,
        error: { code: kind === 'scope' ? 'scope_denied' : 'lease_required' },
      });
    }
    expect(seen).toEqual([]);
    expect(tmpLeft()).toEqual([]);
  });

  it('exécution au nom du compte (compte@session) et filtres de sortie de la porte commune', async () => {
    await start();
    const res = await send('openCompetitionFile', [body({ password: 'p' }, Buffer.from('abc'))]);
    expect(res.status).toBe(200);
    expect(seen[0].author).toMatch(new RegExp(`^${adminId}@.+`));
    expect(outputs).toEqual(['openCompetitionFile']);
  });

  it('droit refusé : une ligne au journal de sécurité, identifiants seulement', async () => {
    await start();
    const assistant = accounts.create({
      login: 'ass',
      password: 'mot-de-passe-assistant',
      role: 'assistant',
    });
    const ck = `${STATION_COOKIE}=${accounts.openSession(assistant.id).token}`;
    const res = await send(
      'openCompetitionFile',
      [body({ password: 'secret-pw' }, Buffer.from('x'))],
      {
        headers: { cookie: ck },
      }
    );
    expect(res.status).toBe(403);
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        account: assistant.id,
        command: 'openCompetitionFile',
        decision: 'permission_denied',
      })
    );
    expect(JSON.stringify(audit.mock.calls)).not.toContain('secret-pw');
  });

  it('mot de passe changé ou droit retiré pendant l’envoi : refus après lecture, rien d’exécuté', async () => {
    await start();
    for (const change of [
      (id: string) => accounts.update(id, { password: 'nouveau-mot-de-passe-9' }),
      (id: string) => accounts.update(id, { roleIds: ['assistant'] }),
    ]) {
      const other = accounts.create({
        login: `u${Math.random().toString(36).slice(2, 8)}`,
        password: 'mot-de-passe-autre-1',
        role: 'admin',
      });
      const ck = `${STATION_COOKIE}=${accounts.openSession(other.id).token}`;
      const b = body({}, Buffer.from('fichier'));
      const result = send('openCompetitionFile', [b.subarray(0, 8), b.subarray(8)], {
        gapMs: 250,
        headers: { cookie: ck },
      });
      setTimeout(() => change(other.id), 100);
      const res = await result;
      expect([401, 403]).toContain(res.status);
    }
    expect(seen).toEqual([]);
    expect(tmpLeft()).toEqual([]);
  });

  it('mot de passe du préambule absent des journaux de l’application', async () => {
    await start();
    const { logger } = await import('../../shared/services/logger');
    const spies = (['info', 'warn', 'error', 'debug'] as const).map(k => vi.spyOn(logger, k));
    await send('openCompetitionFile', [body({ password: 'secret-pw-journal' }, Buffer.from('x'))]);
    for (const s of spies) {
      expect(JSON.stringify(s.mock.calls)).not.toContain('secret-pw-journal');
      s.mockRestore();
    }
  });
});

describe('route d’envoi : centaines de correspondances du club', () => {
  it('préambule volumineux (800 correspondances) transmis intact', async () => {
    await start();
    const mappings: Record<string, string | null> = {};
    for (let i = 0; i < 800; i++) mappings[`tireur-${i}`] = i % 3 ? `membre-${i}` : null;
    const res = await send('importClubCompetition', [
      body({ clubId: 'c1', competitions: ['e1'], mappings }, Buffer.from('zipbpm')),
    ]);
    // Droit club:write absent du compte admin ? Admin le détient : la porte laisse passer
    expect(res.status).toBe(200);
    expect(seen[0].input.mappings).toEqual(mappings);
  });
});

describe('route d’envoi : rien lu avant la porte (ADR-0110 § 4)', () => {
  it('sans le droit de l’opération : 403 rendu corps inachevé', async () => {
    await start();
    const assistant = accounts.create({
      login: 'ass2',
      password: 'mot-de-passe-assistant',
      role: 'assistant',
    });
    const ck = `${STATION_COOKIE}=${accounts.openSession(assistant.id).token}`;
    expect(await earlyStatus('openCompetitionFile', Buffer.from([0, 0]), { cookie: ck })).toBe(403);
    expect(seen).toEqual([]);
  });

  it('épreuve hors portée ou bail manquant : refus dès le préambule, avant le fichier', async () => {
    await start();
    for (const kind of ['scope', 'lease'] as const) {
      refuseAt = kind;
      const preambleOnly = body({ competitionId: 'hors' }, Buffer.alloc(0));
      expect(await earlyStatus('importFencersArchive', preambleOnly)).toBe(403);
    }
    expect(seen).toEqual([]);
    expect(tmpLeft()).toEqual([]);
  });

  it('valeurs de délai : 30 s d’inactivité, 4 min au total', async () => {
    const { UPLOAD_IDLE_MS, UPLOAD_TOTAL_MS } = await import('./stationUpload');
    expect(UPLOAD_IDLE_MS).toBe(30_000);
    expect(UPLOAD_TOTAL_MS).toBe(4 * 60_000);
  });
});
