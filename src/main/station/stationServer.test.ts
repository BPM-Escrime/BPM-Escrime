/**
 * Mode Client-Serveur (docs/adr/0029) : serveur unique des postes clients, désactivé par défaut,
 * port 8065 ou le port libre suivant, HTTPS par défaut ; connexion des comptes, jeton,
 * révocation, toutes les épreuves du poste, données complètes.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { io, type Socket as ClientSocket } from 'socket.io-client';
import { DatabaseManager } from '../../database';
import { hasNodeSqlite } from '../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../shared/types';
import { buildDefaultCompetitionSettings } from '../../shared/utils/defaultCompetitionSettings';
import type { ApiEnvelope } from '../../shared/api/client';
import { createStationAccounts, type StationAccounts } from '../stationAccounts';
import { createStationAudit } from '../stationAudit';
import { setNameMasking } from '../remote/publicDto';
import { ensureCert } from '../certManager';
import { STATION_COOKIE, STATION_LOGIN_PATH, STATION_PASSWORD_PATH } from './stationApi';
import { createSetupPort, writeStationSetup } from './stationSetup';
import { logger } from '../../shared/services/logger';
import {
  createStationServer,
  IMAGE_PASSWORD_WARNING,
  INITIAL_PASSWORD_WARNING,
  readStationServerSettings,
  sanitizeStationServerSettings,
  STATION_SOCKET_LIMITS,
  type StationServer,
} from './stationServer';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));
vi.mock('electron', () => ({ ipcMain: { handle: vi.fn(), on: vi.fn() } }));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let competitionId: string;
let dir: string;
let accounts: StationAccounts;
let station: StationServer;
let reserve: Set<number>;
let base: string;
const sockets: ClientSocket[] = [];

/** Port de départ propre à l'essai (au-dessus de 20000) */
const somePort = () => 20000 + Math.floor(Math.random() * 20000);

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
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-station-'));
  // Poste en --server : le compte admin est utilisable (ADR-0060) ; les tests desktop n'en créent pas
  accounts = createStationAccounts(() => dir, undefined, { serverMode: true });
  reserve = new Set<number>();
  station = createStationServer({
    db,
    userDataDir: () => dir,
    accounts: () => accounts,
    host: '127.0.0.1',
    reserve,
  });
});

afterEach(async () => {
  for (const s of sockets.splice(0)) s.close();
  await station.stop();
  setNameMasking('full');
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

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

d('mode Client-Serveur : réglages et cycle de vie (docs/adr/0029)', () => {
  it('désactivé par défaut : port 8065, HTTPS, rien n’écoute', () => {
    expect(station.status()).toEqual({
      enabled: false,
      port: 8065,
      useHttps: true,
      startAtLaunch: false,
      running: false,
    });
    expect(sanitizeStationServerSettings({ port: 80 })).toMatchObject({ port: 8065 });
  });

  it('activé : écoute sur le port demandé, réglages enregistrés, arrêt à la désactivation', async () => {
    const port = somePort();
    const changed = vi.fn();
    station.onChange(changed);
    const on = await station.update({ enabled: true, port, useHttps: false });
    expect(on).toMatchObject({ running: true, actualPort: port, url: `http://127.0.0.1:${port}` });
    expect(reserve.has(port)).toBe(true);
    expect(readStationServerSettings(dir)).toEqual({
      enabled: true,
      port,
      useHttps: false,
      startAtLaunch: false,
    });
    expect(changed).toHaveBeenCalledWith(expect.objectContaining({ running: true }));
    const off = await station.update({ enabled: false });
    expect(off).toMatchObject({ running: false, enabled: false });
    expect(reserve.has(port)).toBe(false);
    // Arrêt annoncé aussi : l'annonce mDNS est retirée (main.ts, announcedEndpoints)
    expect(changed).toHaveBeenLastCalledWith(expect.objectContaining({ running: false }));
    await station.update({ enabled: true });
    await station.stop();
    expect(changed).toHaveBeenLastCalledWith(expect.objectContaining({ running: false }));
  });

  it('port pris : port libre suivant', async () => {
    const port = somePort();
    const busy = net.createServer();
    await new Promise<void>(r => busy.listen(port, '127.0.0.1', r));
    try {
      const s = await station.update({ enabled: true, port, useHttps: false });
      expect(s.running).toBe(true);
      expect(s.actualPort).toBeGreaterThan(port);
    } finally {
      await new Promise<void>(r => busy.close(() => r()));
    }
  });

  it('ports des serveurs distants réservés : sautés', async () => {
    const port = somePort();
    reserve.add(port);
    const s = await station.update({ enabled: true, port, useHttps: false });
    expect(s.actualPort).toBe(port + 1);
  });

  it('serveur unique : connexion des comptes et /api, rien d’autre', async () => {
    base = (await station.update({ enabled: true, port: somePort(), useHttps: false })).url!;
    for (const page of ['/', '/dt/', '/arene1', '/arene1/arbitre', '/api/dt/login']) {
      expect((await fetch(`${base}${page}`)).status, page).toBe(404);
    }
  });

  it('démarrage impossible : codes du catalogue (port_in_use, internal), rien n’écoute', async () => {
    const port = somePort();
    for (let p = port; p < port + 100; p++) reserve.add(p);
    expect(await station.update({ enabled: true, port, useHttps: false })).toMatchObject({
      enabled: true,
      running: false,
      error: 'port_in_use',
    });
    // Adresse absente du poste : écoute refusée (EADDRNOTAVAIL), cause journalisée
    const elsewhere = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '203.0.113.1',
    });
    try {
      expect(await elsewhere.update({ port: somePort() })).toMatchObject({
        running: false,
        error: 'internal',
      });
    } finally {
      await elsewhere.stop();
    }
  });

  it('HTTPS : empreinte du certificat du poste', async () => {
    const s = await station.update({ enabled: true, port: somePort() });
    expect(s.url).toMatch(/^https:\/\/127\.0\.0\.1:\d+$/);
    expect(s.fingerprint).toBe((await ensureCert(dir)).fingerprint);
  });

  it('réglages enregistrés appliqués au démarrage de l’application', async () => {
    const port = somePort();
    fs.writeFileSync(
      path.join(dir, 'station-server.json'),
      JSON.stringify({ enabled: true, port, useHttps: false })
    );
    expect(await station.apply()).toMatchObject({ running: true, actualPort: port });
  });

  it('option « au démarrage » : mode serveur activé et démarré à chaque lancement', async () => {
    const port = somePort();
    await station.update({ startAtLaunch: true, port, useHttps: false });
    // Arrêt manuel du mode serveur : l'option le réactive au lancement suivant
    await station.update({ enabled: false });
    expect(station.status()).toMatchObject({ enabled: false, running: false, startAtLaunch: true });
    const relaunched = await station.apply();
    expect(relaunched).toMatchObject({ enabled: true, running: true, actualPort: port });
    expect(readStationServerSettings(dir)).toMatchObject({ enabled: true, startAtLaunch: true });
  });
});

d('mode Client-Serveur : comptes, connexion et /api (docs/adr/0029)', () => {
  const ACCOUNT_PASSWORD = 'mot-de-passe-assistant';
  const stationLogin = (login: string, password: string) =>
    fetch(`${base}${STATION_LOGIN_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ login, password }),
    });
  beforeEach(async () => {
    base = (await station.update({ enabled: true, port: somePort(), useHttps: false })).url!;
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

  it('identifiants faux refusés ; justes : jeton et cookie, /api servi', async () => {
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
    // Jeton (client Electron) ou cookie (navigateur)
    expect(await getCompetition(await connect(undefined, body.token))).toMatchObject({ ok: true });
    const cookie = `${STATION_COOKIE}=${body.token}`;
    expect(await getCompetition(await connect(cookie))).toMatchObject({ ok: true });
    await expect(connect(undefined, 'jeton-inconnu')).rejects.toThrow('auth_required');
  });

  it('origine du handshake : cookie valide, autre origine refusée ; même hôte accepté (ADR-0060 lot 4)', async () => {
    accounts.create({ login: 'o1', password: ACCOUNT_PASSWORD, role: 'assistant' });
    const body = await (await stationLogin('o1', ACCOUNT_PASSWORD)).json();
    const cookie = `${STATION_COOKIE}=${body.token}`;
    const host = new URL(base).host;
    const connectFrom = (origin: string) => {
      const s = io(`${base}/api`, {
        transports: ['websocket'],
        reconnection: false,
        extraHeaders: { cookie, origin },
      });
      sockets.push(s);
      return new Promise<void>((resolve, reject) => {
        s.once('connect', () => resolve());
        s.once('connect_error', reject);
      });
    };
    // Autre origine de site tiers : refusé malgré le cookie valide
    await expect(connectFrom('https://evil.example')).rejects.toThrow('websocket error');
    // Même hôte que le serveur : accepté avec le même cookie
    await expect(connectFrom(`${new URL(base).protocol}//${host}`)).resolves.toBeUndefined();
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

  it('refus d’un compte sur le vrai /api : une ligne dans station-audit.log (ADR-0054 § 8)', async () => {
    await station.stop();
    station = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      stationPort: () => ({ accounts, audit: createStationAudit(() => dir) }) as never,
    });
    const account = accounts.create({ login: 'a1', password: ACCOUNT_PASSWORD, role: 'assistant' });
    base = (await station.update({ enabled: true, port: somePort(), useHttps: false })).url!;
    const { token, sessionId } = await (await stationLogin('a1', ACCOUNT_PASSWORD)).json();
    const s = await connect(undefined, token);
    const r = await new Promise<ApiEnvelope<any>>(res =>
      s.emit('api:invoke', 'createCompetition', { title: 'Interdite' }, res)
    );
    expect(r.ok).toBe(false);
    const lines = fs.readFileSync(path.join(dir, 'station-audit.log'), 'utf8').trim().split('\n');
    expect(JSON.parse(lines[lines.length - 1])).toMatchObject({
      account: account.id,
      session: sessionId,
      command: 'createCompetition',
      decision: 'permission_denied',
    });
    expect(lines.join('')).not.toContain('Interdite');
  });

  it('désactiver le mode serveur ferme les connexions des postes clients', async () => {
    accounts.create({ login: 'a1', password: ACCOUNT_PASSWORD, role: 'assistant' });
    const { token } = await (await stationLogin('a1', ACCOUNT_PASSWORD)).json();
    const s = await connect(undefined, token);
    const gone = new Promise<string>(r => s.once('disconnect', r));
    await station.update({ enabled: false });
    await gone;
    expect(s.connected).toBe(false);
  });

  it('seau à jetons par socket : ouverture d’une épreuve servie, rafale démesurée fermée (#2727)', async () => {
    accounts.create({ login: 'a1', password: ACCOUNT_PASSWORD, role: 'assistant' });
    const { token } = await (await stationLogin('a1', ACCOUNT_PASSWORD)).json();
    const s = await connect(undefined, token);
    // Ouvrir une épreuve au poste client : une trentaine de requêtes d'un coup, au-delà du seau
    // de la Vue DT (40) ; servies, socket gardé
    const burst = await Promise.all(Array.from({ length: 60 }, () => getCompetition(s)));
    expect(burst.every(r => r.ok)).toBe(true);
    expect(s.connected).toBe(true);
    const gone = new Promise<string>(r => s.once('disconnect', r));
    for (let i = 0; i < STATION_SOCKET_LIMITS.eventBurst + 50; i++) {
      s.emit('api:invoke', 'getCompetition', { competitionId });
    }
    expect(await gone).toBe('io server disconnect');
  });

  it('sessions connectées (compte, adresse, heure) ; arrêt : postes clients renvoyés au poste seul', async () => {
    accounts.create({ login: 'a1', password: ACCOUNT_PASSWORD, role: 'assistant' });
    expect(station.sessions()).toEqual([]);
    const before = Date.now();
    const { token } = await (await stationLogin('a1', ACCOUNT_PASSWORD)).json();
    const s = await connect(undefined, token);
    const [session] = station.sessions();
    expect(session).toMatchObject({ login: 'a1', address: '127.0.0.1' });
    // Identifiant de session : exclut la session appelante d'un contrôle (docs/adr/0106 § 3)
    expect(typeof session.sessionId).toBe('string');
    expect(session.sessionId?.length).toBeGreaterThan(0);
    expect(session.connectedAt).toBeGreaterThanOrEqual(before - 1000);
    // « io server disconnect » : le poste client revient au poste seul, sans reconnexion
    const gone = new Promise<string>(r => s.once('disconnect', r));
    await station.stop();
    expect(await gone).toBe('io server disconnect');
    expect(station.sessions()).toEqual([]);
  });

  it('données complètes pour un compte, sans le masquage des noms du réseau public', async () => {
    setNameMasking('initials');
    accounts.create({ login: 'a1', password: ACCOUNT_PASSWORD, role: 'assistant' });
    const { token } = await (await stationLogin('a1', ACCOUNT_PASSWORD)).json();
    db.addFencer(competitionId, { firstName: 'Léa', lastName: 'Dupont', license: 'L1' } as never);
    const s = await connect(undefined, token);
    const r = await new Promise<ApiEnvelope<any>>(res =>
      s.emit('api:invoke', 'listFencers', { competitionId }, res)
    );
    expect(r.ok && r.data[0]).toMatchObject({ lastName: 'Dupont', license: 'L1' });
  });
});

d('mode serveur --server : réglages de l\u2019exécution seulement (docs/adr/0060)', () => {
  it('application web : / protégée, /login servi en --server seulement (ADR-0060 lot 5)', async () => {
    const webDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-web-srv-'));
    fs.writeFileSync(path.join(webDir, 'index.html'), '<div id="root"></div>');
    fs.writeFileSync(path.join(webDir, 'login.html'), '<form id="login-form"></form>');
    const account = accounts.create({
      login: 'w2',
      password: 'mot-de-passe-solide-2',
      role: 'assistant',
    });
    const cookie = `${STATION_COOKIE}=${accounts.openSession(account.id).token}`;
    const port = somePort();
    const serverRun = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      webDir,
      runOverride: { enabled: true, port, useHttps: false },
    });
    const origin = `http://127.0.0.1:${port}`;
    try {
      await serverRun.apply();
      const noCookie = await fetch(`${origin}/`, { redirect: 'manual' });
      expect(noCookie.status).toBe(302);
      expect(noCookie.headers.get('location')).toBe('/login');
      expect((await fetch(`${origin}/`, { headers: { cookie } })).status).toBe(200);
      const login = await fetch(`${origin}/login`);
      expect(login.status).toBe(200);
      expect(login.headers.get('content-security-policy')).toContain("script-src 'self'");
    } finally {
      await serverRun.stop();
      fs.rmSync(webDir, { recursive: true, force: true });
    }
  });

  it('application web absente hors --server : / et /login non servis', async () => {
    const webDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-web-desk-'));
    fs.writeFileSync(path.join(webDir, 'index.html'), '<div id="root"></div>');
    fs.writeFileSync(path.join(webDir, 'login.html'), '<form></form>');
    const port = somePort();
    const serverDesk = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      webDir,
    });
    try {
      const status = await serverDesk.update({ enabled: true, port, useHttps: false });
      const origin = status.url!;
      expect((await fetch(`${origin}/login`)).status).toBe(404);
      expect((await fetch(`${origin}/`, { redirect: 'manual' })).status).toBe(404);
    } finally {
      await serverDesk.stop();
      fs.rmSync(webDir, { recursive: true, force: true });
    }
  });

  it('allume le serveur sans écrire station-server.json', async () => {
    const port = somePort();
    const serverRun = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      runOverride: { enabled: true, port, useHttps: false },
    });
    try {
      const status = await serverRun.apply();
      expect(status).toMatchObject({
        enabled: true,
        running: true,
        actualPort: port,
        useHttps: false,
      });
      expect(fs.existsSync(path.join(dir, 'station-server.json'))).toBe(false);
    } finally {
      await serverRun.stop();
    }
  });

  it('runOverride jamais écrit : update ne persiste que les réglages enregistrés', async () => {
    const port = somePort();
    const serverRun = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      runOverride: { enabled: true, port, useHttps: false },
    });
    try {
      await serverRun.apply();
      await serverRun.update({ startAtLaunch: true });
      const written = JSON.parse(fs.readFileSync(path.join(dir, 'station-server.json'), 'utf8'));
      expect(written).toEqual({ enabled: false, port: 8065, useHttps: true, startAtLaunch: true });
    } finally {
      await serverRun.stop();
    }
  });

  it('--server avec startAtLaunch enregistré : le fichier n’est pas réécrit au démarrage', async () => {
    fs.writeFileSync(
      path.join(dir, 'station-server.json'),
      JSON.stringify({ enabled: false, port: 8065, useHttps: true, startAtLaunch: true })
    );
    const port = somePort();
    const serverRun = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      runOverride: { enabled: true, port, useHttps: false },
    });
    try {
      const status = await serverRun.apply();
      expect(status).toMatchObject({ running: true, actualPort: port });
      const written = JSON.parse(fs.readFileSync(path.join(dir, 'station-server.json'), 'utf8'));
      expect(written.enabled).toBe(false);
    } finally {
      await serverRun.stop();
    }
  });

  it('--server : update ne déplace pas le serveur de la ligne de commande', async () => {
    const port = somePort();
    const serverRun = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      runOverride: { enabled: true, port, useHttps: false },
    });
    try {
      await serverRun.apply();
      const status = await serverRun.update({ port: port + 1, useHttps: true });
      expect(status).toMatchObject({ running: true, actualPort: port, useHttps: false });
    } finally {
      await serverRun.stop();
    }
  });

  it('--server : compte initial admin / admin — pas de jeton tant que le mot de passe par défaut est là', async () => {
    const port = somePort();
    const serverRun = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      runOverride: { enabled: true, port, useHttps: false },
    });
    try {
      await serverRun.apply();
      const at = `http://127.0.0.1:${port}`;
      const login = (l: string, p: string) =>
        fetch(`${at}${STATION_LOGIN_PATH}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ login: l, password: p }),
        });
      const refused = await login('admin', 'admin');
      expect(refused.status).toBe(403);
      expect(await refused.json()).toEqual({ success: false, error: 'password_change_required' });
      expect(refused.headers.get('set-cookie')).toBeNull();

      const change = (body: object) =>
        fetch(`${at}${STATION_PASSWORD_PATH}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
      expect(
        (await change({ login: 'admin', password: 'admin', newPassword: 'admin' })).status
      ).toBe(400);
      expect(
        (await change({ login: 'admin', password: 'faux', newPassword: 'nouveau-mot-2026' })).status
      ).toBe(401);
      const ok = await change({
        login: 'admin',
        password: 'admin',
        newPassword: 'nouveau-mot-2026',
      });
      expect(ok.status).toBe(200);
      expect(accounts.initialPasswordPending()).toBe(false);
      expect((await login('admin', 'admin')).status).toBe(401);
      const session = await login('admin', 'nouveau-mot-2026');
      expect(session.status).toBe(200);
      expect(session.headers.get('set-cookie')).toContain(`${STATION_COOKIE}=`);
    } finally {
      await serverRun.stop();
    }
  });

  it('hors --server : pas de route de changement du mot de passe initial', async () => {
    const at = (await station.update({ enabled: true, port: somePort(), useHttps: false })).url!;
    const res = await fetch(`${at}${STATION_PASSWORD_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ login: 'x', password: 'y', newPassword: 'z' }),
    });
    expect(res.status).toBe(404);
  });

  it('hors --server : apply ne crée aucun compte initial', async () => {
    const port = somePort();
    const plain = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
    });
    try {
      await plain.update({ enabled: true, port, useHttps: false });
      await plain.apply();
      expect(accounts.list()).toEqual([]);
      expect(accounts.initialPasswordPending()).toBe(false);
    } finally {
      await plain.stop();
    }
  });

  it('--server : échecs répétés sur la route de changement → refus (LoginGuard partagé)', async () => {
    const port = somePort();
    const serverRun = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      runOverride: { enabled: true, port, useHttps: false },
    });
    try {
      await serverRun.apply();
      const at = `http://127.0.0.1:${port}`;
      const change = () =>
        fetch(`${at}${STATION_PASSWORD_PATH}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            login: 'admin',
            password: 'faux',
            newPassword: 'nouveau-mot-2026',
          }),
        });
      const statuses: number[] = [];
      for (let i = 0; i < 6; i++) statuses.push((await change()).status);
      // Cinq échecs avec identifiants faux (401), puis refus par LoginGuard
      expect(statuses.slice(0, 5).every(st => st === 401)).toBe(true);
      expect(statuses[5]).toBe(429);
      expect(accounts.initialPasswordPending()).toBe(true);
    } finally {
      await serverRun.stop();
    }
  });
});

d('--server : périmètre réseau et verrou (ADR-0080)', () => {
  const ACCOUNT_PASSWORD = 'mot-de-passe-assistant';
  it('--server-http : HTTP seulement sur la boucle locale, même si une autre interface est demandée', async () => {
    const port = somePort();
    const serverRun = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '0.0.0.0',
      reserve,
      runOverride: { enabled: true, port, useHttps: false },
    });
    try {
      const status = await serverRun.apply();
      expect(status.running).toBe(true);
      expect(status.url).toBe(`http://127.0.0.1:${status.actualPort}`);
    } finally {
      await serverRun.stop();
    }
  });

  it('--server : refus dès la connexion hors du réseau autorisé, jeton valide ou non, WebSocket compris', async () => {
    const lan = { base: 0xc0a80000, bits: 16 }; // 192.168.0.0/16
    const open = async (remote: string, subnets: (typeof lan)[]) => {
      const port = somePort();
      const srv = createStationServer({
        db,
        userDataDir: () => dir,
        accounts: () => accounts,
        host: '127.0.0.1',
        reserve,
        runOverride: { enabled: true, port, useHttps: false },
        lanInterfaces: () => subnets.map(subnet => ({ address: '192.168.0.1', subnet })),
        remoteAddressOf: () => remote,
      });
      await srv.apply();
      return { srv, at: `http://127.0.0.1:${port}` };
    };
    const login = (at: string) =>
      fetch(`${at}${STATION_LOGIN_PATH}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ login: 'a1', password: ACCOUNT_PASSWORD }),
      });
    accounts.create({ login: 'a1', password: ACCOUNT_PASSWORD, role: 'assistant' });

    // Adresse du réseau autorisé : servie, et jeton émis
    const inside = await open('192.168.4.7', [lan]);
    const token = await (async () => {
      try {
        const res = await login(inside.at);
        expect(res.status).toBe(200);
        return ((await res.json()) as { token: string }).token;
      } finally {
        await inside.srv.stop();
      }
    })();

    // Adresse publique ou autre réseau : connexion coupée, même avec un jeton valide
    for (const remote of ['8.8.8.8', '10.9.9.9']) {
      const outside = await open(remote, [lan]);
      try {
        await expect(login(outside.at)).rejects.toThrow();
        await expect(
          fetch(`${outside.at}/api/ping`, { headers: { cookie: `${STATION_COOKIE}=${token}` } })
        ).rejects.toThrow();
        const ws = io(outside.at, {
          path: '/socket.io',
          transports: ['websocket'],
          reconnection: false,
          extraHeaders: { cookie: `${STATION_COOKIE}=${token}` },
        });
        sockets.push(ws);
        await new Promise<void>(resolve => {
          ws.on('connect_error', () => resolve());
          ws.on('connect', () => resolve());
        });
        expect(ws.connected).toBe(false);
      } finally {
        await outside.srv.stop();
      }
    }

    // Aucun sous-réseau (aucune interface) : la boucle locale seulement, jamais « tout »
    const none = await open('192.168.4.7', []);
    try {
      await expect(login(none.at)).rejects.toThrow();
    } finally {
      await none.srv.stop();
    }
  });

  it("--server : plage de l'assistant appliquée sans redémarrage, connexion ouverte hors plage fermée (ADR-0099 § 5)", async () => {
    let remote = '192.168.4.7';
    const port = somePort();
    const srv = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      runOverride: { enabled: true, port, useHttps: false },
      lanInterfaces: () => [{ address: '192.168.0.1', subnet: { base: 0xc0a80000, bits: 16 } }],
      remoteAddressOf: () => remote,
    });
    accounts.create({ login: 'a1', password: ACCOUNT_PASSWORD, role: 'assistant' });
    await srv.apply();
    const at = `http://127.0.0.1:${port}`;
    try {
      const res = await fetch(`${at}${STATION_LOGIN_PATH}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ login: 'a1', password: ACCOUNT_PASSWORD }),
      });
      expect(res.status).toBe(200);
      const { token } = (await res.json()) as { token: string };
      const ws = io(at, {
        path: '/socket.io',
        transports: ['websocket'],
        reconnection: false,
        extraHeaders: { cookie: `${STATION_COOKIE}=${token}` },
      });
      sockets.push(ws);
      await new Promise<void>(resolve => ws.on('connect', () => resolve()));
      const closed = new Promise<void>(resolve => ws.on('disconnect', () => resolve()));

      // Plage de l'assistant qui exclut l'adresse : appliquée sans redémarrage
      writeStationSetup(dir, { allowedSubnet: '10.0.0.0/8', completedAt: '2026-12-18T10:00:00Z' });
      await closed;
      expect(ws.connected).toBe(false);
      await expect(
        fetch(`${at}/api/ping`, { headers: { cookie: `${STATION_COOKIE}=${token}` } })
      ).rejects.toThrow();

      // Une adresse de la nouvelle plage est servie, toujours sans redémarrage
      remote = '10.1.2.3';
      expect(
        (await fetch(`${at}/api/ping`, { headers: { cookie: `${STATION_COOKIE}=${token}` } }))
          .status
      ).not.toBe(403);
    } finally {
      await srv.stop();
    }
  });

  it("--server : l'assistant, appelé par le vrai /api, reçoit l'adresse du navigateur (docs/adr/0099 § 3)", async () => {
    const lan = [{ address: '192.168.0.1', subnet: { base: 0xc0a80000, bits: 16 } }];
    const port = somePort();
    const srv = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      runOverride: { enabled: true, port, useHttps: false },
      lanInterfaces: () => lan,
      remoteAddressOf: () => '192.168.4.7',
      stationPort: () =>
        ({
          accounts,
          audit: createStationAudit(() => dir),
          setup: createSetupPort(
            () => dir,
            () => lan
          ),
        }) as never,
    });
    accounts.create({ login: 'adm', password: ACCOUNT_PASSWORD, role: 'admin' });
    await srv.apply();
    const at = `http://127.0.0.1:${port}`;
    try {
      const res = await fetch(`${at}${STATION_LOGIN_PATH}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ login: 'adm', password: ACCOUNT_PASSWORD }),
      });
      const { token } = (await res.json()) as { token: string };
      const socket = io(`${at}/api`, {
        transports: ['websocket'],
        reconnection: false,
        auth: { token },
      });
      sockets.push(socket);
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', () => resolve());
        socket.once('connect_error', reject);
      });
      const call = (name: string, input: object) =>
        new Promise<{ ok: boolean; data?: Record<string, unknown>; error?: { code: string } }>(
          resolve => socket.emit('api:invoke', name, input, resolve)
        );
      // Plages proposées par les interfaces actives
      expect((await call('getFirstSetup', {})).data?.proposed).toEqual(['192.168.0.0/16']);
      // Plage qui exclut l'adresse du navigateur (192.168.4.7) : refusée
      expect((await call('completeFirstSetup', { allowedSubnet: '10.0.0.0/8' })).error?.code).toBe(
        'invalid_input'
      );
      // Plage qui la contient : acceptée, écrite, assistant terminé
      const done = await call('completeFirstSetup', { allowedSubnet: '192.168.4.0/24' });
      expect(done.ok).toBe(true);
      expect(done.data).toMatchObject({ done: true, allowedSubnet: '192.168.4.0/24' });
    } finally {
      await srv.stop();
    }
  });

  it('--server en HTTPS : écoute sur la boucle locale et les interfaces privées, rien d’autre', async () => {
    const port = somePort();
    const srv = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      reserve,
      runOverride: { enabled: true, port, useHttps: true },
      // 127.0.0.2 tient lieu d'interface privée ; 127.0.0.3 n'est écoutée par personne
      lanInterfaces: () => [{ address: '127.0.0.2', subnet: { base: 0x7f000000, bits: 8 } }],
    });
    const reach = (host: string) =>
      new Promise<boolean>(resolve => {
        const sock = net.connect(port, host);
        sock.once('connect', () => (sock.destroy(), resolve(true)));
        sock.once('error', () => resolve(false));
      });
    try {
      const status = await srv.apply();
      expect(status.running).toBe(true);
      // L'adresse annoncée est celle du réseau local, pas la boucle locale
      expect(status.url).toBe(`https://127.0.0.2:${status.actualPort}`);
      expect(await reach('127.0.0.1')).toBe(true);
      expect(await reach('127.0.0.2')).toBe(true);
      expect(await reach('127.0.0.3')).toBe(false);
    } finally {
      await srv.stop();
    }
    // Arrêt : plus aucune interface n'écoute
    expect(await reach('127.0.0.2')).toBe(false);
  });

  it('hors --server : aucune garde réseau, le serveur du poste reste inchangé (ADR-0029)', async () => {
    const port = somePort();
    const srv = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      // Adresse publique simulée : ignorée sans --server
      remoteAddressOf: () => '8.8.8.8',
    });
    accounts.create({ login: 'h1', password: 'mot-de-passe-assistant', role: 'assistant' });
    try {
      await srv.update({ enabled: true, port, useHttps: false });
      const res = await fetch(`http://127.0.0.1:${port}${STATION_LOGIN_PATH}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ login: 'h1', password: 'mot-de-passe-assistant' }),
      });
      expect(res.status).toBe(200);
    } finally {
      await srv.stop();
    }
  });

  it('--server : verrou de 15 min par compte et adresse, journal de démarrage', async () => {
    const port = somePort();
    const info = vi.spyOn(logger, 'info');
    const serverRun = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      runOverride: { enabled: true, port, useHttps: false },
    });
    try {
      await serverRun.apply();
      expect(
        info.mock.calls.some(c => String(c[1]).includes('--server : écoute 127.0.0.1, HTTP'))
      ).toBe(true);
      const at = `http://127.0.0.1:${port}`;
      const login = (who: string, password: string) =>
        fetch(`${at}${STATION_LOGIN_PATH}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ login: who, password }),
        });
      accounts.create({ login: 'b1', password: ACCOUNT_PASSWORD, role: 'assistant' });
      const statuses: number[] = [];
      for (let i = 0; i < 6; i++) statuses.push((await login('b1', 'faux')).status);
      expect(statuses.slice(0, 5).every(st => st === 401)).toBe(true);
      const locked = await login('b1', ACCOUNT_PASSWORD);
      expect(locked.status).toBe(429);
      expect(Number(locked.headers.get('retry-after'))).toBeGreaterThan(14 * 60);
      // Clé compte + adresse : la fenêtre par minute passée, un autre compte
      // de la même adresse n'est pas verrouillé, le compte fautif l'est encore
      accounts.create({ login: 'b2', password: ACCOUNT_PASSWORD, role: 'assistant' });
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2 * 60_000 });
      expect((await login('b2', ACCOUNT_PASSWORD)).status).toBe(200);
      expect((await login('b1', ACCOUNT_PASSWORD)).status).toBe(429);
    } finally {
      vi.useRealTimers();
      info.mockRestore();
      await serverRun.stop();
    }
  });
});

d('--server : compte admin de bout en bout sur /api (ADR-0060, lot 3)', () => {
  it('admin ouvre /api : fonctions du poste servies, dossiers et chemins refusés ou retirés', async () => {
    const port = somePort();
    const serverRun = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      runOverride: { enabled: true, port, useHttps: false },
    });
    try {
      await serverRun.apply();
      const at = `http://127.0.0.1:${port}`;
      const post = (path: string, body: object) =>
        fetch(`${at}${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
      expect(
        (
          await post(STATION_PASSWORD_PATH, {
            login: 'admin',
            password: 'admin',
            newPassword: 'nouveau-mot-2026',
          })
        ).status
      ).toBe(200);
      const login = await post(STATION_LOGIN_PATH, {
        login: 'admin',
        password: 'nouveau-mot-2026',
      });
      const { token } = (await login.json()) as { token: string };
      const socket = io(`${at}/api`, {
        transports: ['websocket'],
        reconnection: false,
        auth: { token },
      });
      sockets.push(socket);
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', () => resolve());
        socket.once('connect_error', reject);
      });
      const call = (name: string, input: object) =>
        new Promise<{ ok: boolean; data?: Record<string, unknown> }>(resolve =>
          socket.emit('api:invoke', name, input, resolve)
        );
      // Le port du poste n'est pas branché dans ce harnais : on vérifie que le garde laisse passer
      // (permission_denied absent) et que les refus constants restent refusés
      const call2 = (name: string, input: object) =>
        call(name, input) as Promise<{ ok: boolean; error?: { code: string } }>;
      expect((await call2('listStationAccounts', {})).error?.code).not.toBe('permission_denied');
      // Dossier de l'agent enregistré : absent de la sortie de getStationSettings sur le socket
      db.settings.updateSettings({ agentFolders: ['/srv/docs'] });
      const settings = (await call2('getStationSettings', {})) as { ok: boolean; data?: object };
      expect(settings.ok).toBe(true);
      expect(settings.data).toBeDefined();
      expect(settings.data).not.toHaveProperty('agentFolders');
      expect((await call2('getBackupDir', {})).error?.code).toBe('permission_denied');
      expect((await call2('updateStationServerSettings', { enabled: false })).error?.code).toBe(
        'permission_denied'
      );
    } finally {
      await serverRun.stop();
    }
  });
});

d('--server : plan publié par un compte, réseau rediffusé (docs/adr/0079 §9)', () => {
  it('admin publie le plan de la journée : kiosque et arènes prévenus, comme depuis l’écran', async () => {
    const port = somePort();
    const changed = vi.fn();
    const serverRun = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      runOverride: { enabled: true, port, useHttps: false },
      announced: { changed },
    });
    try {
      await serverRun.apply();
      const at = `http://127.0.0.1:${port}`;
      const post = (path: string, body: object) =>
        fetch(`${at}${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
      await post(STATION_PASSWORD_PATH, {
        login: 'admin',
        password: 'admin',
        newPassword: 'nouveau-mot-2026',
      });
      const login = await post(STATION_LOGIN_PATH, {
        login: 'admin',
        password: 'nouveau-mot-2026',
      });
      const { token } = (await login.json()) as { token: string };
      const socket = io(`${at}/api`, {
        transports: ['websocket'],
        reconnection: false,
        auth: { token },
      });
      sockets.push(socket);
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', () => resolve());
        socket.once('connect_error', reject);
      });
      const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 2 });
      const res = await new Promise<{ ok: boolean; data?: { version: number } }>(resolve =>
        socket.emit(
          'api:invoke',
          'publishDayPlan',
          { dayId: day.id, expectedVersion: 0, confirmMoves: false },
          resolve
        )
      );
      expect(res).toMatchObject({ ok: true, data: { version: 1 } });
      expect(changed).toHaveBeenCalledOnce();
    } finally {
      await serverRun.stop();
    }
  });
});

d('--server : mots de passe absents du journal (ADR-0060, hors image RPi)', () => {
  it('connexion refusée et changement : ni l’ancien ni le nouveau mot de passe ne sont journalisés', async () => {
    const NEW_PASSWORD = 'nouveau-mot-2026-secret';
    const OLD_TRY = 'essai-faux-secret';
    const logged: string[] = [];
    const spies = (['debug', 'info', 'warn', 'error'] as const).map(level =>
      vi.spyOn(logger, level).mockImplementation((...args: unknown[]) => {
        logged.push(JSON.stringify(args));
      })
    );
    const port = somePort();
    const serverRun = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      runOverride: { enabled: true, port, useHttps: false },
    });
    try {
      await serverRun.apply();
      const at = `http://127.0.0.1:${port}`;
      await fetch(`${at}${STATION_LOGIN_PATH}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ login: 'admin', password: OLD_TRY }),
      });
      const changed = await fetch(`${at}${STATION_PASSWORD_PATH}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ login: 'admin', password: 'admin', newPassword: NEW_PASSWORD }),
      });
      expect(changed.status).toBe(200);
      const all = logged.join('\n');
      expect(all).not.toContain(NEW_PASSWORD);
      expect(all).not.toContain(OLD_TRY);
      expect(all).not.toContain('"password"');
      expect(all).not.toContain('"newPassword"');
    } finally {
      spies.forEach(s => s.mockRestore());
      await serverRun.stop();
    }
  });
});

d('--server : avertissement au démarrage tant que le mot de passe par défaut est là', () => {
  it('texte sans mot de passe : « mot de passe par défaut » seulement', () => {
    expect(INITIAL_PASSWORD_WARNING).toContain('mot de passe par défaut');
    expect(INITIAL_PASSWORD_WARNING).not.toMatch(/mot de passe\s*:\s*\S/);
  });

  it('--server : avertissement dans le journal au démarrage tant que le mot de passe par défaut est là', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const port = somePort();
    const serverRun = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      runOverride: { enabled: true, port, useHttps: false },
    });
    try {
      await serverRun.apply();
      expect(warn).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining(INITIAL_PASSWORD_WARNING)
      );
    } finally {
      warn.mockRestore();
      await serverRun.stop();
    }
  });

  it('image Raspberry Pi : journal « mot de passe à changer », et le moteur ne crée pas admin / admin (ADR-0075)', async () => {
    vi.stubEnv('BPM_ESCRIME_IMAGE', '1');
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const port = somePort();
    const serverRun = createStationServer({
      db,
      userDataDir: () => dir,
      accounts: () => accounts,
      host: '127.0.0.1',
      reserve,
      runOverride: { enabled: true, port, useHttps: false },
    });
    try {
      // Le paquet a créé admin avant le service ; le moteur n'en crée aucun
      await serverRun.apply();
      expect(accounts.hasAccounts()).toBe(false);
      accounts.setAdminPassword('Kq7mXvT3nRz9WpLc', 'init');
      await serverRun.apply();
      const lines = warn.mock.calls.map(c => String(c[1]));
      expect(lines.some(l => l.includes(IMAGE_PASSWORD_WARNING))).toBe(true);
      expect(lines.some(l => l.includes('par défaut'))).toBe(false);
    } finally {
      vi.unstubAllEnvs();
      warn.mockRestore();
      await serverRun.stop();
    }
  });
});
