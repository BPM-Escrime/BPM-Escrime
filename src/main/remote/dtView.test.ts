/**
 * Espace « Vue DT » (docs/adr/0020) : connexion par mot de passe, cookie, poignée de main de
 * /api, fermeture et changement de mot de passe ; commandes configureDtView / getDtViewStatus.
 * Comptes du multi-poste (docs/adr/0029, lot 3) : connexion, jeton, révocation.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io, type Socket as ClientSocket } from 'socket.io-client';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseManager } from '../../database';
import { hasNodeSqlite } from '../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../shared/types';
import { buildDefaultCompetitionSettings } from '../../shared/utils/defaultCompetitionSettings';
import type { ApiEnvelope } from '../../shared/api/client';
import { invoke } from '../engine/api/engine';
import type { CommandContext } from '../engine/commands/context';
import { LoginGuard } from './auth';
import { DT_COOKIE, DtViewAccess, STATION_COOKIE, STATION_LOGIN_PATH } from './dtView';
import { createStationAccounts, type StationAccounts } from '../stationAccounts';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const PASSWORD = 'motdepasse-dt';

let db: DatabaseManager;
let competitionId: string;
let dt: DtViewAccess;
let http: HttpServer;
let server: Server;
let base: string;
let sessionId: string | undefined;
const sockets: ClientSocket[] = [];
let accountsDir: string;
let accounts: StationAccounts;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  competitionId = db.createCompetition({
    title: 'Salle',
    date: new Date('2026-12-06'),
    weapon: Weapon.SABRE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: buildDefaultCompetitionSettings({
      weapon: Weapon.SABRE,
      category: Category.SENIOR,
    }) as never,
  }).id;
  sessionId = competitionId;
  accountsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-accounts-'));
  accounts = createStationAccounts(() => accountsDir);
  dt = new DtViewAccess(() => accounts);
  const app = express();
  app.use(express.json());
  const guard = new LoginGuard();
  guard.failureDelayMs = 0;
  dt.registerRoutes(app, {
    loginGuard: guard,
    clientIp: () => '192.168.1.20',
    competitionId: () => sessionId,
  });
  http = createServer(app);
  server = new Server(http);
  dt.attach(server, { db, emitChange: () => undefined }, () => sessionId, {
    maxSocketsPerIp: 30,
    eventBurst: 40,
    eventsPerSec: 20,
  });
  await new Promise<void>(r => http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(http.address() as { port: number }).port}`;
});

afterEach(async () => {
  for (const s of sockets.splice(0)) s.close();
  await new Promise<void>(r => server.close(() => r()));
  db.close();
  fs.rmSync(accountsDir, { recursive: true, force: true });
});

const login = (password: string) =>
  fetch(`${base}/api/dt/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password }),
  });

/** Cookie de session renvoyé par une connexion réussie */
async function cookieOf(password = PASSWORD): Promise<string> {
  const res = await login(password);
  expect(res.status).toBe(200);
  const set = res.headers.get('set-cookie') ?? '';
  expect(set).toContain('HttpOnly');
  return set.split(';')[0];
}

function connect(cookie?: string, token?: string): Promise<ClientSocket> {
  const s = io(`${base}/api`, {
    transports: ['websocket'],
    reconnection: false,
    extraHeaders: cookie ? { cookie } : {},
    ...(token ? { auth: { token } } : {}),
  });
  sockets.push(s);
  return new Promise((resolve, reject) => {
    s.once('connect', () => resolve(s));
    s.once('connect_error', reject);
  });
}

d('espace Vue DT (docs/adr/0020)', () => {
  it('fermé par défaut : connexion refusée, statut', async () => {
    expect(dt.status()).toEqual({ enabled: false, configured: false });
    expect((await login(PASSWORD)).status).toBe(403);
    const status = await (await fetch(`${base}/api/dt/status`)).json();
    expect(status).toEqual({ enabled: false, configured: false, authenticated: false });
  });

  it('mot de passe faux refusé ; juste : cookie, puis /api servi', async () => {
    dt.setPassword(PASSWORD);
    dt.setEnabled(true);
    expect((await login('mauvais-mot')).status).toBe(401);
    await expect(connect()).rejects.toThrow('auth_required');
    const cookie = await cookieOf();
    expect(cookie.startsWith(`${DT_COOKIE}=`)).toBe(true);
    const s = await connect(cookie);
    const r = await new Promise<ApiEnvelope<any>>(res =>
      s.emit('api:invoke', 'getCompetition', { competitionId }, res)
    );
    expect(r).toMatchObject({ ok: true, data: { title: 'Salle' } });
  });

  it('débit limité par IP : 429 au-delà de 60 requêtes par minute', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 61; i++) codes.push((await fetch(`${base}/api/dt/status`)).status);
    expect(codes.slice(0, 60).every(c => c === 200)).toBe(true);
    expect(codes[60]).toBe(429);
  });

  it('page /dt/ : coquille en mémoire avec CSP ; épreuve donnée une fois connecté', async () => {
    const page = await fetch(`${base}/dt/`);
    expect(page.status).toBe(200);
    expect(page.headers.get('content-security-policy')).toContain("script-src 'nonce-");
    const html = await page.text();
    expect(html).toContain('src="/dt/dt.js"');
    expect(html).toMatch(/<script nonce="[^"]+" src="\/dt\/dt\.js">/);

    dt.setPassword(PASSWORD);
    dt.setEnabled(true);
    const anon = await (await fetch(`${base}/api/dt/status`)).json();
    expect(anon).not.toHaveProperty('competitionId');
    const cookie = await cookieOf();
    const logged = await (await fetch(`${base}/api/dt/status`, { headers: { cookie } })).json();
    expect(logged).toMatchObject({ authenticated: true, competitionId });
  });

  it('session non démarrée : rien n’est servi', async () => {
    dt.setPassword(PASSWORD);
    dt.setEnabled(true);
    const s = await connect(await cookieOf());
    sessionId = undefined;
    const r = await new Promise<ApiEnvelope>(res =>
      s.emit('api:invoke', 'getCompetition', { competitionId }, res)
    );
    expect(r).toMatchObject({ ok: false, error: { code: 'permission_denied' } });
  });

  it('fermeture ou nouveau mot de passe : vues déconnectées, jeton invalidé', async () => {
    dt.setPassword(PASSWORD);
    dt.setEnabled(true);
    const cookie = await cookieOf();
    const s = await connect(cookie);
    const gone = new Promise<string>(r => s.once('disconnect', r));
    dt.setPassword('autre-mot-de-passe');
    await gone;
    expect(dt.isAuthorized(cookie)).toBe(false);
    await expect(connect(cookie)).rejects.toThrow('auth_required');

    const fresh = await cookieOf('autre-mot-de-passe');
    const s2 = await connect(fresh);
    const gone2 = new Promise<string>(r => s2.once('disconnect', r));
    dt.setEnabled(false);
    await gone2;
    expect(dt.isAuthorized(fresh)).toBe(false);
  });
});

d('comptes du multi-poste : connexion et /api (docs/adr/0029, lot 3)', () => {
  const ACCOUNT_PASSWORD = 'mot-de-passe-assistant';
  const stationLogin = (login: string, password: string) =>
    fetch(`${base}${STATION_LOGIN_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ login, password }),
    });
  const getCompetition = (s: ClientSocket) =>
    new Promise<ApiEnvelope<any>>(res =>
      s.emit('api:invoke', 'getCompetition', { competitionId }, res)
    );

  it('sans compte : connexion fermée', async () => {
    const res = await stationLogin('assistant-1', ACCOUNT_PASSWORD);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ success: false, closed: true });
  });

  it('identifiants faux refusés ; justes : jeton et cookie, /api servi sans la Vue DT', async () => {
    const account = accounts.create({
      login: 'Assistant-1',
      password: ACCOUNT_PASSWORD,
      role: 'assistant',
    });
    expect((await stationLogin('assistant-1', 'mauvais-mot-de-passe')).status).toBe(401);
    expect((await stationLogin('inconnu', ACCOUNT_PASSWORD)).status).toBe(401);
    const res = await stationLogin(' assistant-1 ', ACCOUNT_PASSWORD);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ success: true, account: { id: account.id, role: 'assistant' } });
    expect(JSON.stringify(body)).not.toContain('scrypt');
    expect(res.headers.get('set-cookie')).toContain(`${STATION_COOKIE}=${body.token}; HttpOnly`);
    // Vue DT fermée : le compte passe par son jeton (client) ou son cookie (navigateur)
    expect(await getCompetition(await connect(undefined, body.token))).toMatchObject({ ok: true });
    const cookie = `${STATION_COOKIE}=${body.token}`;
    expect(await getCompetition(await connect(cookie))).toMatchObject({ ok: true });
    await expect(connect(undefined, 'jeton-inconnu')).rejects.toThrow('auth_required');
  });

  it('mot de passe changé ou compte supprimé : sockets fermés, jeton refusé', async () => {
    const account = accounts.create({ login: 'a1', password: ACCOUNT_PASSWORD, role: 'assistant' });
    const { token } = await (await stationLogin('a1', ACCOUNT_PASSWORD)).json();
    const s = await connect(undefined, token);
    const gone = new Promise<string>(r => s.once('disconnect', r));
    accounts.update(account.id, { password: 'nouveau-mot-de-passe' });
    await gone;
    await expect(connect(undefined, token)).rejects.toThrow('auth_required');

    const { token: t2 } = await (await stationLogin('a1', 'nouveau-mot-de-passe')).json();
    const s2 = await connect(undefined, t2);
    const gone2 = new Promise<string>(r => s2.once('disconnect', r));
    accounts.remove(account.id);
    await gone2;
    await expect(connect(undefined, t2)).rejects.toThrow('auth_required');
  });

  it('tentatives limitées comme pour les arènes : 429 après plusieurs échecs', async () => {
    accounts.create({ login: 'a1', password: ACCOUNT_PASSWORD, role: 'assistant' });
    const codes: number[] = [];
    for (let i = 0; i < 8; i++)
      codes.push((await stationLogin('a1', 'mauvais-mot-de-passe')).status);
    expect(codes[0]).toBe(401);
    expect(codes).toContain(429);
    // Bloqué même avec le bon mot de passe
    expect((await stationLogin('a1', ACCOUNT_PASSWORD)).status).toBe(429);
  });

  it('pointage d’un compte : journal au nom du compte (source station), code d’échec stable', async () => {
    const account = accounts.create({
      login: 'a1',
      password: ACCOUNT_PASSWORD,
      role: 'assistant',
    });
    const bad = await stationLogin('a1', 'mauvais-mot-de-passe');
    expect(await bad.json()).toEqual({ success: false, error: 'invalid_credentials' });
    const { token, sessionId: session } = await (await stationLogin('a1', ACCOUNT_PASSWORD)).json();
    db.addFencer(competitionId, { firstName: 'Léa', lastName: 'Dupont' } as never);
    const [fencer] = db.getFencersByCompetition(competitionId);
    const s = await connect(undefined, token);
    const r = await new Promise<ApiEnvelope<any>>(res =>
      s.emit('api:invoke', 'checkIn', { competitionId, fencers: [fencer.id], present: true }, res)
    );
    expect(r.ok).toBe(true);
    const events = db.eventLog.getSince(competitionId);
    expect(events[events.length - 1]).toMatchObject({
      source: 'station',
      author: `${account.id}@${session}`,
    });
  });

  it('fermer la Vue DT ne ferme pas les sockets des comptes', async () => {
    accounts.create({ login: 'a1', password: ACCOUNT_PASSWORD, role: 'assistant' });
    const { token } = await (await stationLogin('a1', ACCOUNT_PASSWORD)).json();
    const s = await connect(undefined, token);
    dt.setPassword(PASSWORD);
    dt.setEnabled(false);
    expect(await getCompetition(s)).toMatchObject({ ok: true });
  });
});

d('configureDtView, getDtViewStatus (docs/adr/0020)', () => {
  const ctxWith = (port?: DtViewAccess): CommandContext => ({
    db,
    remote: { stop: () => undefined, settingsChanged: () => undefined, dtView: () => port },
  });
  const run = (ctx: CommandContext, op: string, input: Record<string, unknown>) =>
    invoke(ctx, op as never, { competitionId, ...input } as never) as Promise<any>;

  it('serveur arrêté : statut éteint, réglage refusé', async () => {
    const ctx = ctxWith(undefined);
    expect(await run(ctx, 'getDtViewStatus', {})).toEqual({
      running: false,
      enabled: false,
      configured: false,
    });
    await expect(run(ctx, 'configureDtView', { enabled: true })).rejects.toMatchObject({
      code: 'remote_not_running',
    });
  });

  it('ouvrir exige un mot de passe robuste ; dryRun sans effet', async () => {
    const port = new DtViewAccess();
    const ctx = ctxWith(port);
    await expect(run(ctx, 'configureDtView', { enabled: true })).rejects.toMatchObject({
      code: 'weak_password',
    });
    await expect(
      run(ctx, 'configureDtView', { enabled: true, password: 'court' })
    ).rejects.toMatchObject({ code: 'weak_password' });
    expect(
      await run(ctx, 'configureDtView', { enabled: true, password: PASSWORD, dryRun: true })
    ).toEqual({ dryRun: true, enabled: false, configured: false });
    expect(await run(ctx, 'configureDtView', { enabled: true, password: PASSWORD })).toEqual({
      dryRun: false,
      enabled: true,
      configured: true,
    });
    // Retirer le mot de passe d'un espace ouvert : refusé ; le fermer d'abord
    await expect(run(ctx, 'configureDtView', { password: '' })).rejects.toMatchObject({
      code: 'weak_password',
    });
    expect(await run(ctx, 'configureDtView', { enabled: false, password: '' })).toMatchObject({
      enabled: false,
      configured: false,
    });
    expect(await run(ctx, 'getDtViewStatus', {})).toEqual({
      running: true,
      enabled: false,
      configured: false,
    });
  });
});
