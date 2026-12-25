/**
 * Envoi HTTP de bout en bout, moteur réel (docs/adr/0110) : un .bpm chiffré de plus de 1 Mio
 * passe par la route, même résultat que le moteur appelé directement ; réseau autorisé,
 * purge au démarrage, `maxHttpBufferSize` inchangé, Socket.IO refuse toujours > 1 Mo.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { io } from 'socket.io-client';
import { DatabaseManager } from '../../database';
import { Category, Gender, Weapon, type Fencer } from '../../shared/types';
import { invoke } from '../engine/api/engine';
import { createStationAccounts, type StationAccounts } from '../stationAccounts';
import { STATION_COOKIE } from './stationApi';
import { createStationServer, type StationServer } from './stationServer';
import { UPLOAD_TMP_PREFIX } from './stationUpload';

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn(), on: vi.fn() } }));

const somePort = () => 20000 + Math.floor(Math.random() * 20000);
let dir: string;
let db: DatabaseManager;
let accounts: StationAccounts;
let station: StationServer | null = null;
let cookie: string;

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-upload-e2e-'));
  db = new DatabaseManager(path.join(dir, 'bellepoule.db'));
  await db.open();
  accounts = createStationAccounts(() => dir, undefined, { serverMode: true });
  const admin = accounts.create({ login: 'adm', password: 'mot-de-passe-admin-1', role: 'admin' });
  cookie = `${STATION_COOKIE}=${accounts.openSession(admin.id).token}`;
});
afterEach(async () => {
  await station?.stop();
  station = null;
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

async function start(extra: Partial<Parameters<typeof createStationServer>[0]> = {}) {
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
  return (await station.apply()).url!;
}

const frame = (fields: object, file: Buffer) => {
  const json = Buffer.from(JSON.stringify(fields));
  const head = Buffer.alloc(4);
  head.writeUInt32BE(json.length, 0);
  return Buffer.concat([head, json, file]);
};

describe('envoi HTTP de bout en bout (ADR-0110)', () => {
  it('route montée après le réseau autorisé et avant tout analyseur de corps', () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/main/station/stationServer.ts'),
      'utf8'
    );
    const gate = src.indexOf('app.use(networkGate(');
    const upload = src.indexOf('access.registerUpload(');
    const json = src.indexOf("app.use(express.json({ limit: '10kb' }))");
    expect(gate).toBeGreaterThan(0);
    expect(upload).toBeGreaterThan(gate);
    expect(json).toBeGreaterThan(upload);
  });

  it('.bpm chiffré de plus de 1 Mio : ouvert par la route, même résultat que le moteur direct', async () => {
    const id = db.createCompetition({
      title: 'Gros',
      date: new Date('2026-12-06'),
      weapon: Weapon.EPEE,
      gender: Gender.MALE,
      category: Category.SENIOR,
    } as never).id;
    const noise = (i: number) =>
      `data:image/png;base64,${(i % 7).toString(36)}${'AbCd'.repeat(3000)}${i}`;
    for (let i = 0; i < 400; i++) {
      db.addFencer(id, { firstName: 'P', lastName: `Nom${i}`, photo: noise(i) } as Fencer as never);
    }
    const ctx = { db, emitChange: () => undefined };
    const file = (await invoke(
      ctx,
      'getEncryptedCompetitionFile' as never,
      {
        competitionId: null,
        password: 'motdepasse',
      } as never
    )) as { content: string };
    const bytes = Buffer.from(file.content, 'base64');
    expect(bytes.length).toBeGreaterThan(1024 * 1024);
    // Résultat du moteur appelé directement, sur la même base : le contrôle de référence
    const direct = (await invoke(
      ctx,
      'openCompetitionFile' as never,
      {
        content: file.content,
        password: 'motdepasse',
      } as never
    )) as { competitionIds: string[] };

    const at = await start();
    const res = await fetch(`${at}/api/upload/openCompetitionFile`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', origin: at, cookie },
      body: frame({ password: 'motdepasse' }, bytes) as never,
    });
    expect(res.status).toBe(200);
    const env = (await res.json()) as { ok: boolean; data: { competitionIds: string[] } };
    expect(env.ok).toBe(true);
    expect(env.data.competitionIds).toEqual(direct.competitionIds);
    expect(fs.readdirSync(dir).filter(f => f.startsWith(UPLOAD_TMP_PREFIX))).toEqual([]);
  });

  it('mauvais mot de passe : même erreur enveloppée que Socket.IO (wrong_password)', async () => {
    const ctx = { db, emitChange: () => undefined };
    db.createCompetition({
      title: 'C',
      date: new Date('2026-12-06'),
      weapon: Weapon.EPEE,
      gender: Gender.MALE,
      category: Category.SENIOR,
    } as never);
    const file = (await invoke(
      ctx,
      'getEncryptedCompetitionFile' as never,
      {
        competitionId: null,
        password: 'motdepasse',
      } as never
    )) as { content: string };
    const at = await start();
    const res = await fetch(`${at}/api/upload/openCompetitionFile`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', origin: at, cookie },
      body: frame({ password: 'faux-mot-de-passe' }, Buffer.from(file.content, 'base64')) as never,
    });
    expect(await res.json()).toMatchObject({ ok: false, error: { code: 'wrong_password' } });
  });

  it('purge au démarrage du serveur : les .upload-* d’un arrêt brutal sont supprimés', async () => {
    const left = path.join(dir, `${UPLOAD_TMP_PREFIX}1-abc`);
    fs.writeFileSync(left, 'reste');
    await start();
    expect(fs.existsSync(left)).toBe(false);
  });

  it('derrière le réseau autorisé : adresse hors réseau, 403 de la garde, jeton valide ou non', async () => {
    const lan = { base: 0xc0a80000, bits: 16 };
    const at = await start({
      lanInterfaces: () => [{ address: '192.168.0.1', subnet: lan }],
      remoteAddressOf: () => '8.8.8.8',
    });
    // Hors réseau autorisé : refus dès la connexion (ADR-0080), la route n'est jamais atteinte
    await expect(
      fetch(`${at}/api/upload/openCompetitionFile`, {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream', origin: at, cookie },
        body: frame({}, Buffer.from('x')) as never,
      })
    ).rejects.toThrow();
  });

  it('Socket.IO : un message de plus de 1 Mo est toujours refusé (connexion coupée)', async () => {
    const at = await start();
    const socket = io(`${at}/api`, {
      transports: ['websocket'],
      reconnection: false,
      extraHeaders: { cookie },
    });
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
    });
    const closed = new Promise<string>(resolve => socket.once('disconnect', r => resolve(r)));
    socket.emit(
      'invoke',
      'openCompetitionFile',
      { content: 'A'.repeat(1_200_000) },
      () => undefined
    );
    expect(await closed).toBeTruthy();
    socket.close();
  });

  it('maxHttpBufferSize inchangé sur les serveurs (garde-fou de source)', () => {
    const read = (f: string) => fs.readFileSync(path.join(process.cwd(), f), 'utf8');
    expect(read('src/main/station/stationServer.ts')).toMatch(/maxHttpBufferSize: 1e6/);
    expect(read('src/main/remote/serverSetup.ts')).toMatch(/maxHttpBufferSize: 1e6/);
    expect(read('src/main/remote/publicDisplayServer.ts')).toMatch(/maxHttpBufferSize: 1e5/);
  });
});
