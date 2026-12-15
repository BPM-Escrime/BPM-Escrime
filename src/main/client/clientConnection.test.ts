/**
 * Poste client (docs/adr/0029, lot 4) : vrai poste serveur (mode Client-Serveur : route de connexion, /api, comptes,
 * base SQLite), en HTTP sur la boucle locale et en HTTPS avec le certificat auto-signé du poste.
 * Empreinte confirmée puis retenue, empreinte changée refusée, HTTP hors boucle locale à
 * accepter, relais des opérations d'épreuve, journal au nom du compte, fermeture par le serveur.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import http from 'http';
import https from 'https';
import { Server } from 'socket.io';
import { DatabaseManager } from '../../database';
import { hasNodeSqlite } from '../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../shared/types';
import { invoke } from '../engine/api/engine';
import { listMatches } from '../engine/commands/sport';
import { buildDefaultCompetitionSettings } from '../../shared/utils/defaultCompetitionSettings';
import { LoginGuard } from '../remote/auth';
import { StationApiAccess } from '../station/stationApi';
import { createStationAccounts, type StationAccounts } from '../stationAccounts';
import { ensureCert } from '../certManager';
import {
  createClientConnection,
  isLoopbackHost,
  pinnedTls,
  serverOrigin,
  type ClientConnection,
} from './clientConnection';
import { relayed } from '../engine/api/ipcAdapter';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));
vi.mock('electron', () => ({ ipcMain: { handle: vi.fn(), on: vi.fn() } }));

const d = hasNodeSqlite ? describe : describe.skip;
const PASSWORD = 'mot-de-passe-assistant';

let db: DatabaseManager;
let competitionId: string;
let serverDir: string;
let clientDir: string;
let accounts: StationAccounts;
let httpServer: http.Server | https.Server;
let io: Server;
let base: string;
let fingerprint: string;
let client: ClientConnection;

async function startServer(secure: boolean) {
  const app = express();
  app.use(express.json());
  const guard = new LoginGuard();
  guard.failureDelayMs = 0;
  const station = new StationApiAccess(() => accounts);
  station.registerRoutes(app, { loginGuard: guard, clientIp: () => '192.168.1.20' });
  if (secure) {
    const cert = await ensureCert(serverDir);
    fingerprint = cert.fingerprint;
    httpServer = https.createServer({ cert: cert.cert, key: cert.key }, app);
  } else {
    httpServer = http.createServer(app);
  }
  io = new Server(httpServer);
  station.attach(
    io,
    { db, emitChange: () => undefined },
    {
      maxSocketsPerIp: 30,
      eventBurst: 40,
      eventsPerSec: 20,
    }
  );
  await new Promise<void>(r => httpServer.listen(0, '127.0.0.1', r));
  const port = (httpServer.address() as { port: number }).port;
  base = `${secure ? 'https' : 'http'}://127.0.0.1:${port}`;
}

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  competitionId = db.createCompetition({
    title: 'Salle',
    date: new Date('2026-12-06'),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: buildDefaultCompetitionSettings({
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
    }) as never,
  }).id;
  db.addFencer(competitionId, { firstName: 'Léa', lastName: 'Dupont', license: 'L1' } as never);
  serverDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-server-'));
  clientDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-client-'));
  accounts = createStationAccounts(() => serverDir);
  accounts.create({ login: 'assistant-1', password: PASSWORD, role: 'assistant' });
  client = createClientConnection({ userDataDir: () => clientDir });
});

afterEach(async () => {
  client.disconnect();
  await new Promise<void>(r => io.close(() => r()));
  db.close();
  fs.rmSync(serverDir, { recursive: true, force: true });
  fs.rmSync(clientDir, { recursive: true, force: true });
});

const login = { login: 'assistant-1', password: PASSWORD };

d('poste client en HTTP sur la boucle locale (docs/adr/0029, lot 4)', () => {
  beforeEach(() => startServer(false));

  it('se connecte sans avertissement ; relaie lecture et saisie au nom du compte', async () => {
    const state = await client.connect({ url: base, ...login });
    expect(state).toEqual({ status: 'connected', url: base, login: 'assistant-1' });
    const relay = client.relay()!;
    const read = await relay.invoke('listFencers', { competitionId });
    expect(read.ok && (read.data as any[])[0]).toMatchObject({ lastName: 'Dupont', license: 'L1' });

    const [fencer] = db.getFencersByCompetition(competitionId);
    const write = await relay.invoke('checkIn', {
      competitionId,
      fencers: [fencer.id],
      present: true,
    });
    expect(write.ok).toBe(true);
    const events = db.eventLog.getSince(competitionId);
    expect(events[events.length - 1]).toMatchObject({ source: 'station' });

    const denied = await relay.invoke('generatePools', { competitionId });
    expect(denied).toMatchObject({ ok: false, error: { code: 'permission_denied' } });
  });

  it('un poste client saisit un score de poule, le poste serveur le voit', async () => {
    for (let i = 0; i < 3; i++) {
      db.addFencer(competitionId, {
        lastName: `NOM${i}`,
        firstName: `P${i}`,
        club: `Club ${i}`,
        ranking: i + 2,
        status: FencerStatus.CHECKED_IN,
      } as never);
    }
    for (const f of db.getFencersByCompetition(competitionId)) {
      db.updateFencer(f.id, { status: FencerStatus.CHECKED_IN } as never);
    }
    const serverCtx = { db, emitChange: () => undefined };
    await invoke(serverCtx, 'generatePools', { competitionId, poolCount: 1 });
    const [match] = listMatches(serverCtx, competitionId);

    await client.connect({ url: base, ...login });
    const r = await client.relay()!.invoke('recordScore', {
      competitionId,
      matchId: match.matchId,
      scoreA: 5,
      scoreB: 3,
    });
    expect(r.ok).toBe(true);
    const after = listMatches(serverCtx, competitionId).find(m => m.matchId === match.matchId);
    expect(after).toMatchObject({ scoreA: 5, scoreB: 3 });
    // Saisie sans expectedRevision : un autre match passe aussi, sans conflit de révision
    const other = listMatches(serverCtx, competitionId).find(m => m.matchId !== match.matchId)!;
    const second = await client.relay()!.invoke('recordScore', {
      competitionId,
      matchId: other.matchId,
      scoreA: 2,
      scoreB: 5,
    });
    expect(second.ok).toBe(true);
    const history = db.eventLog.getMatchHistory(competitionId, match.matchId);
    expect(history[history.length - 1]).toMatchObject({ type: 'ScoreRecorded', source: 'station' });
  });

  it('abonnement relayé : événements de l’épreuve du serveur', async () => {
    await client.connect({ url: base, ...login });
    const events: unknown[] = [];
    await client.relay()!.subscribe('onCompetitionEvents', { competitionId }, e => events.push(e));
    const [fencer] = db.getFencersByCompetition(competitionId);
    const { publishCompetitionEvent } = await import('../engine/api/events');
    publishCompetitionEvent({ type: 'fencers:changed', competitionId });
    await vi.waitFor(() => expect(events.length).toBeGreaterThan(0));
    expect(fencer).toBeDefined();
  });

  it('abonnements identiques partagés : un seul sur le serveur, remis à chacun (#2727)', async () => {
    const { WS_API_EVENTS, WS_API_NAMESPACE } = await import('../engine/api/wsAdapter');
    const packets: string[] = [];
    io.of(WS_API_NAMESPACE).use((socket, next) => {
      socket.onAny((event: string) => packets.push(event));
      next();
    });
    await client.connect({ url: base, ...login });
    const relay = client.relay()!;
    // L'écran d'une épreuve : une quinzaine d'abonnements identiques, plus que la Vue DT n'en a
    const events: number[] = [];
    const offs = await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        relay.subscribe('onCompetitionEvents', { competitionId }, () => events.push(i))
      )
    );
    expect(packets.filter(p => p === WS_API_EVENTS.subscribe)).toHaveLength(1);
    const { publishCompetitionEvent } = await import('../engine/api/events');
    publishCompetitionEvent({ type: 'session:changed', competitionId });
    await vi.waitFor(() => expect(events).toHaveLength(25));

    // Tous partis sauf un : l'abonnement du serveur reste
    offs.slice(1).forEach(off => off());
    expect(packets.filter(p => p === WS_API_EVENTS.unsubscribe)).toHaveLength(0);
    events.length = 0;
    publishCompetitionEvent({ type: 'session:changed', competitionId });
    await vi.waitFor(() => expect(events).toEqual([0]));

    // Dernier parti : désabonnement au serveur ; un nouvel abonné en rouvre un
    offs[0]();
    await vi.waitFor(() =>
      expect(packets.filter(p => p === WS_API_EVENTS.unsubscribe)).toHaveLength(1)
    );
    await relay.subscribe('onCompetitionEvents', { competitionId }, () => events.push(99));
    expect(packets.filter(p => p === WS_API_EVENTS.subscribe)).toHaveLength(2);
    events.length = 0;
    publishCompetitionEvent({ type: 'session:changed', competitionId });
    await vi.waitFor(() => expect(events).toEqual([99]));
  });

  it('coupure du transport : reconnexion, abonnements rouverts', async () => {
    const states: string[] = [];
    client.onChange(st => states.push(st.status));
    await client.connect({ url: base, ...login });
    const events: unknown[] = [];
    await client.relay()!.subscribe('onCompetitionEvents', { competitionId }, e => events.push(e));
    // Coupure réseau côté serveur (transport fermé, pas la session)
    for (const c of Object.values((io.engine as any).clients)) (c as any).close();
    await vi.waitFor(() => expect(states).toContain('reconnecting'));
    await vi.waitFor(() => expect(client.state().status).toBe('connected'), { timeout: 10000 });
    const { publishCompetitionEvent } = await import('../engine/api/events');
    await vi.waitFor(
      () => {
        publishCompetitionEvent({ type: 'fencers:changed', competitionId });
        expect(events.length).toBeGreaterThan(0);
      },
      { timeout: 5000 }
    );
  });

  it('identifiants faux refusés ; mot de passe jamais retenu', async () => {
    await expect(
      client.connect({ url: base, login: 'assistant-1', password: 'mauvais' })
    ).rejects.toMatchObject({ code: 'invalid_credentials' });
    await client.connect({ url: base, ...login });
    const stored = fs.readFileSync(path.join(clientDir, 'client-connection.json'), 'utf8');
    expect(stored).not.toContain(PASSWORD);
    expect(JSON.parse(stored)).toEqual({ lastUrl: base });
  });

  it('compte supprimé sur le serveur : poste client déconnecté, sans reprise', async () => {
    const changes: string[] = [];
    client.onChange(s => changes.push(`${s.status}${s.closedByServer ? ':server' : ''}`));
    await client.connect({ url: base, ...login });
    accounts.remove(accounts.list()[0].id);
    await vi.waitFor(() => expect(client.state()).toMatchObject({ status: 'disconnected' }));
    expect(client.state().closedByServer).toBe(true);
    expect(client.relay()).toBeNull();
    expect(changes).toContain('disconnected:server');
  });
});

d('poste client en HTTPS : empreinte épinglée (docs/adr/0029, lot 4)', () => {
  beforeEach(() => startServer(true));

  it('première connexion : empreinte à confirmer, identique à celle du poste serveur', async () => {
    const cert = await client.certificate(base);
    expect(cert).toMatchObject({ secure: true, loopback: true, fingerprint, pinned: 'none' });
    await expect(client.connect({ url: base, ...login })).rejects.toMatchObject({
      code: 'certificate_not_confirmed',
      data: { fingerprint },
    });
    await client.connect({ url: base, ...login, confirmFingerprint: fingerprint });
    expect((await client.relay()!.invoke('getCompetition', { competitionId })).ok).toBe(true);
    // Retenue : plus de confirmation demandée
    client.disconnect();
    expect((await client.certificate(base)).pinned).toBe('match');
    await client.connect({ url: base, ...login });
    expect(client.state().status).toBe('connected');
  });

  it('épinglage : un autre certificat que celui retenu est refusé par TLS', async () => {
    const other = await ensureCert(clientDir);
    expect(other.fingerprint).not.toBe(fingerprint);
    const attempt = (tlsOptions: object) =>
      new Promise<number>((resolve, reject) => {
        https
          .get(`${base}/`, tlsOptions, res => {
            res.resume();
            resolve(res.statusCode ?? 0);
          })
          .on('error', reject);
      });
    const served = await ensureCert(serverDir);
    // TLS accepté : réponse HTTP du serveur (page absente)
    expect(await attempt(pinnedTls(served.cert, fingerprint))).toBe(404);
    await expect(attempt(pinnedTls(other.cert, other.fingerprint))).rejects.toThrow();
    // Bonne autorité mais empreinte attendue différente : checkServerIdentity refuse
    await expect(attempt(pinnedTls(served.cert, other.fingerprint))).rejects.toThrow(
      /Empreinte du certificat/
    );
  });

  it('empreinte différente de celle retenue : connexion refusée', async () => {
    fs.writeFileSync(
      path.join(clientDir, 'client-connection.json'),
      JSON.stringify({ pins: { [base]: 'AA:BB' } })
    );
    expect((await client.certificate(base)).pinned).toBe('mismatch');
    await expect(
      client.connect({ url: base, ...login, confirmFingerprint: fingerprint })
    ).rejects.toMatchObject({ code: 'certificate_mismatch' });
    expect(client.relay()).toBeNull();
  });
});

describe('poste client : adresses et routage (docs/adr/0029, lot 4)', () => {
  it('adresse : origine http(s) seulement, https par défaut, sans identifiants', () => {
    expect(serverOrigin('192.168.1.10:8066').origin).toBe('https://192.168.1.10:8066');
    expect(serverOrigin('http://10.0.0.2:8066/dt/').origin).toBe('http://10.0.0.2:8066');
    expect(() => serverOrigin('ftp://x')).toThrow(
      expect.objectContaining({ code: 'invalid_input' })
    );
    expect(() => serverOrigin('https://u:p@x')).toThrow(
      expect.objectContaining({ code: 'invalid_input' })
    );
    expect(isLoopbackHost('127.0.0.1')).toBe(true);
    expect(isLoopbackHost('[::1]')).toBe(true);
    expect(isLoopbackHost('192.168.1.10')).toBe(false);
  });

  it('HTTP hors boucle locale : à accepter explicitement, avant tout envoi', async () => {
    const c = createClientConnection({ userDataDir: () => os.tmpdir() });
    await expect(
      c.connect({ url: 'http://10.255.255.1:8066', login: 'a', password: 'b' })
    ).rejects.toMatchObject({ code: 'insecure_not_accepted' });
  });

  it('relais : opérations d’épreuve vers le serveur, fonctions du poste en local', () => {
    expect(relayed('recordScore')).toBe(true);
    expect(relayed('listCompetitions')).toBe(true);
    expect(relayed('onCompetitionEvents')).toBe(true);
    for (const op of ['getStationSettings', 'connectServer', 'getClientConnection', 'listVenues']) {
      expect(relayed(op)).toBe(false);
    }
    // comptes, rôles et attributions : station:manage_accounts, servis par le serveur à qui le
    // détient, sous la règle anti-escalade (ADR-0054 § 7) ; journal et catalogue restent locaux
    for (const op of ['listStationAccounts', 'createStationAccount', 'grantStationAccount']) {
      expect(relayed(op)).toBe(true);
    }
    for (const op of ['listPermissions', 'listStationAudit']) expect(relayed(op)).toBe(false);
    expect(relayed('inconnue')).toBe(false);
  });
});
