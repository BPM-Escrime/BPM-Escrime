/**
 * Espace « Jury » (docs/adr/0098) : codes par juge, connexion, cookie lié au juge, liste blanche de
 * /api, écriture au nom du juge, confidentialité, révocation (fermeture, régénération, jury recomposé).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io, type Socket as ClientSocket } from 'socket.io-client';
import { DatabaseManager } from '../../database';
import { hasNodeSqlite } from '../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../shared/types';
import type { ApiEnvelope } from '../../shared/api/client';
import { invoke } from '../engine/api/engine';
import type { CommandContext } from '../engine/commands/context';
import { LoginGuard } from './auth';
import { logger } from '../../shared/services/logger';
import { DtViewAccess } from './dtView';
import { JURY_OPERATIONS } from '../engine/api/wsAdapter';
import {
  JURY_CODE_ALPHABET,
  JURY_CODE_LENGTH,
  JURY_COOKIE,
  JuryAccess,
  newJuryCode,
  normalizeJuryCode,
} from './juryAccess';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let local: CommandContext;
let competitionId: string;
let perf: string;
let jury: JuryAccess;
let guard: LoginGuard;
let http: HttpServer;
let server: Server;
let base: string;
let sessionId: string | undefined;
const sockets: ClientSocket[] = [];

const call = (op: string, input: Record<string, unknown>) =>
  invoke(local, op as never, input as never) as Promise<any>;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  local = { db, remote: { juryAccess: () => jury } as unknown as CommandContext['remote'] };
  competitionId = db.createCompetition({
    title: 'Chorégraphie',
    date: new Date('2026-12-18'),
    weapon: Weapon.LASER,
    gender: Gender.MIXED,
    category: Category.SENIOR,
  }).id;
  sessionId = competitionId;
  await call('setArtisticProfile', { competitionId, profileId: 'laser-asl-ffe-2026-2027' });
  await call('composeArtisticJury', { competitionId, judgeIds: ['j1', 'j2'], presidentId: 'j1' });
  perf = (
    await call('registerArtisticPerformance', {
      competitionId,
      title: 'A',
      order: 1,
      fencerIds: [],
    })
  ).performanceId;

  jury = new JuryAccess(() => sessionId);
  const app = express();
  app.use(express.json());
  guard = new LoginGuard();
  guard.failureDelayMs = 0;
  jury.registerRoutes(app, { loginGuard: guard, clientIp: () => '192.168.1.30' });
  http = createServer(app);
  server = new Server(http);
  new DtViewAccess().attach(
    server,
    { db, emitChange: () => undefined },
    () => sessionId,
    { maxSocketsPerIp: 30, eventBurst: 40, eventsPerSec: 20 },
    jury
  );
  await new Promise<void>(r => http.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(http.address() as { port: number }).port}`;
});

afterEach(async () => {
  for (const s of sockets.splice(0)) s.close();
  await new Promise<void>(r => server.close(() => r()));
  db.close();
});

const login = (code: string) =>
  fetch(`${base}/api/jury/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code }),
  });

async function cookieOf(code: string): Promise<string> {
  const res = await login(code);
  expect(res.status).toBe(200);
  const set = res.headers.get('set-cookie') ?? '';
  expect(set).toContain('HttpOnly');
  expect(set).toContain('SameSite=Strict');
  return set.split(';')[0];
}

function connect(cookie?: string): Promise<ClientSocket> {
  const s = io(`${base}/api`, {
    transports: ['websocket'],
    reconnection: false,
    extraHeaders: cookie ? { cookie } : {},
  });
  sockets.push(s);
  return new Promise((resolve, reject) => {
    s.once('connect', () => resolve(s));
    s.once('connect_error', reject);
  });
}

const invokeWs = (s: ClientSocket, name: string, input: unknown) =>
  new Promise<ApiEnvelope<any>>(res => s.emit('api:invoke', name, input, res));

const CRIT = { story: 8, scenography: 8, space: 8, harmony: 8, interpretation: 8 };
const ballot = (judgeId: string, mark: number) => ({
  competitionId,
  performanceId: perf,
  program: 'single',
  judgeId,
  phrases: [{ phraseId: 'p1', difficulty: 'advanced', mark }],
  criteria: CRIT,
});

/** Ouvre l'espace par la commande du contrat et rend les codes */
async function openCodes(): Promise<Record<string, string>> {
  const r = await call('configureArtisticJuryAccess', { competitionId, enabled: true });
  return Object.fromEntries(r.codes.map((c: any) => [c.judgeId, c.code]));
}

describe('codes (docs/adr/0098 § 2)', () => {
  it('10 signes d’un alphabet sans ambiguïté ; saisie tolérante', () => {
    for (let i = 0; i < 50; i++) {
      const code = newJuryCode();
      expect(code).toHaveLength(JURY_CODE_LENGTH);
      expect([...code].every(c => JURY_CODE_ALPHABET.includes(c))).toBe(true);
    }
    expect(JURY_CODE_ALPHABET).not.toMatch(/[01OIL]/);
    expect(normalizeJuryCode(' ab-cd ef23 ')).toBe('ABCDEF23');
    // Affiché en deux groupes de cinq (ADR-0127 § 9) : la saisie telle quelle est acceptée
    expect(normalizeJuryCode('ABCDE 23456')).toBe('ABCDE23456');
    expect(normalizeJuryCode(42)).toBe('');
  });

  it('le serveur ne garde pas le code en clair', async () => {
    const codes = await openCodes();
    expect(JSON.stringify([...(jury as any).hashes.values()])).not.toContain(codes.j1);
    expect(jury.status()).toEqual({
      enabled: true,
      judgeIds: ['j1', 'j2'],
      connectedJudgeIds: [],
    });
  });
});

d('connexion et /api (docs/adr/0098 §§ 3, 4)', () => {
  it('fermé par défaut : connexion refusée, statut', async () => {
    expect((await login('ABCDEFGHJK')).status).toBe(403);
    expect(await (await fetch(`${base}/api/jury/status`)).json()).toEqual({
      enabled: false,
      authenticated: false,
    });
    await expect(connect()).rejects.toThrow('auth_required');
  });

  it('code faux refusé ; code juste : cookie lié au juge, statut, /api servi', async () => {
    const codes = await openCodes();
    expect((await login('AAAAAAAAAA')).status).toBe(401);
    const cookie = await cookieOf(codes.j2);
    expect(cookie.startsWith(`${JURY_COOKIE}=`)).toBe(true);
    const status = await (await fetch(`${base}/api/jury/status`, { headers: { cookie } })).json();
    expect(status).toEqual({
      enabled: true,
      authenticated: true,
      competitionId,
      judgeId: 'j2',
    });
    const s = await connect(cookie);
    const seat = await invokeWs(s, 'getArtisticSeat', { competitionId });
    expect(seat).toMatchObject({ ok: true, data: { kind: 'judge', judgeId: 'j2' } });
  });

  it('liste blanche : les 13 opérations (10 du juré, 3 du président), et seulement elles', async () => {
    expect([...JURY_OPERATIONS].sort()).toEqual(
      [
        'castArtisticVote',
        'closeArtisticBallot',
        'correctArtisticPenaltyReport',
        'decideArtisticIncident',
        'getArtisticBallot',
        'getArtisticDeliberation',
        'getArtisticSeat',
        'getArtisticState',
        'listArtisticProfiles',
        'onCompetitionEvents',
        'openArtisticVote',
        'reportArtisticPenalty',
        'submitArtisticBallot',
      ].sort()
    );
    const s = await connect(await cookieOf((await openCodes()).j1));
    const ok = async (name: string, input: unknown) =>
      expect(await invokeWs(s, name, input)).toMatchObject({ ok: true });
    await ok('listArtisticProfiles', {});
    await ok('getArtisticState', { competitionId });
    await ok('getArtisticSeat', { competitionId });
    await ok('submitArtisticBallot', ballot('j1', 7));
    await ok('getArtisticBallot', {
      competitionId,
      performanceId: perf,
      program: 'single',
      judgeId: 'j1',
    });
    const reported = await invokeWs(s, 'reportArtisticPenalty', {
      competitionId,
      performanceId: perf,
      program: 'single',
      phraseId: 'p1',
      color: 'yellow',
      reason: 'other',
      authorId: 'j1',
    });
    expect(reported).toMatchObject({ ok: true });
    const reportId = ((await call('getCompetitionEvents', { competitionId })).events as any[]).find(
      e => e.type === 'ArtisticPenaltyReported'
    )?.payload.reportId;
    await ok('correctArtisticPenaltyReport', {
      competitionId,
      performanceId: perf,
      reportId,
      authorId: 'j1',
      color: 'red',
    });
    await ok('closeArtisticBallot', {
      competitionId,
      performanceId: perf,
      program: 'single',
      judgeId: 'j1',
    });
    const sub = await new Promise<ApiEnvelope<any>>(res =>
      s.emit('api:subscribe', 'w1', 'onCompetitionEvents', { competitionId }, res)
    );
    expect(sub).toMatchObject({ ok: true });
  });

  it('président : voit la délibération et tranche ; l’autre juré est refusé par le moteur (ADR-0098 § 4)', async () => {
    const codes = await openCodes();
    const president = await connect(await cookieOf(codes.j1));
    const other = await connect(await cookieOf(codes.j2));
    const penalty = (judgeId: string) => ({
      competitionId,
      performanceId: perf,
      program: 'single',
      phraseId: 'p1',
      color: 'yellow',
      reason: 'involuntary_contact',
      authorId: judgeId,
    });
    const first = await invokeWs(president, 'reportArtisticPenalty', penalty('j1'));
    expect(first).toMatchObject({ ok: true });
    expect(await invokeWs(other, 'reportArtisticPenalty', penalty('j2'))).toMatchObject({
      ok: true,
    });
    const deliberation = { competitionId, performanceId: perf };
    expect(await invokeWs(president, 'getArtisticDeliberation', deliberation)).toMatchObject({
      ok: true,
    });
    expect(await invokeWs(other, 'getArtisticDeliberation', deliberation)).toMatchObject({
      ok: false,
      error: { code: 'artistic_judge_forbidden' },
    });
    const decision = {
      ...deliberation,
      incidentId: (first as any).data.incidentId,
      accepted: true,
      authorityId: 'dt',
    };
    expect(await invokeWs(other, 'decideArtisticIncident', decision)).toMatchObject({
      ok: false,
      error: { code: 'artistic_judge_forbidden' },
    });
    expect(await invokeWs(president, 'decideArtisticIncident', decision)).toMatchObject({
      ok: true,
      data: { outcome: 'accepted' },
    });
  });

  it('liste blanche : toute autre opération, ou autre épreuve, est refusée', async () => {
    const s = await connect(await cookieOf((await openCodes()).j1));
    for (const [name, input] of [
      ['getCompetition', { competitionId }],
      ['composeArtisticJury', { competitionId, judgeIds: ['j1'] }],
      ['configureArtisticJuryAccess', { competitionId, enabled: true }],
      ['getCompetitionEvents', { competitionId }],
      // Ni noms des arbitres, ni présence du jury (ADR-0127 § 8)
      ['listReferees', { competitionId }],
      ['getArtisticJuryAccessStatus', { competitionId }],
      ['getArtisticState', { competitionId: 'autre' }],
      ['getArtisticState', {}],
      // Validation finale et réouverture : jamais au juré, président compris (ADR-0098 § 8)
      [
        'changeArtisticPerformanceStatus',
        { competitionId, performanceId: perf, status: 'validated' },
      ],
      ['reopenArtisticPerformance', { competitionId, performanceId: perf }],
      ['decideArtisticTie', { competitionId, performanceIds: [perf], authorityId: 'j1' }],
      [
        'changeArtisticPassageStatus',
        { competitionId, performanceId: perf, program: 'free', status: 'called' },
      ],
      ['setArtisticRunningOrder', { competitionId, performanceIds: [perf] }],
      ['drawArtisticRunningOrder', { competitionId }],
      ['declareArtisticChoreography', { competitionId, performanceId: perf, declared: {} }],
      ['importArtisticChoreography', { competitionId, performanceId: perf, content: 'AA==' }],
    ] as const) {
      expect(await invokeWs(s, name, input)).toMatchObject({
        ok: false,
        error: { code: 'permission_denied' },
      });
    }
    // Abonnement : seulement l'épreuve du code
    const sub = (input: unknown) =>
      new Promise<ApiEnvelope<any>>(res =>
        s.emit('api:subscribe', 'sub1', 'onCompetitionEvents', input, res)
      );
    expect(await sub({})).toMatchObject({ ok: false, error: { code: 'permission_denied' } });
    expect(await sub({ competitionId: 'autre' })).toMatchObject({ ok: false });
    expect(await sub({ competitionId })).toMatchObject({ ok: true });
  });

  it('vote : voix à tout juré pour lui seul, ouverture au président seul (ADR-0098 § 4, 0127 § 11)', async () => {
    const codes = await openCodes();
    const [j1, j2] = [
      await connect(await cookieOf(codes.j1)),
      await connect(await cookieOf(codes.j2)),
    ];
    const at = { competitionId, performanceId: perf };
    const fault = { ...at, program: 'single', reason: 'late_call' };
    expect(await invokeWs(j2, 'openArtisticVote', fault)).toMatchObject({
      ok: false,
      error: { code: 'artistic_judge_forbidden' },
    });
    const opened = (await invokeWs(j1, 'openArtisticVote', fault)) as any;
    expect(opened).toMatchObject({ ok: true });
    const { incidentId } = opened.data;
    const voice = (judgeId: string, over = {}) => ({
      ...at,
      incidentId,
      judgeId,
      choice: 'against',
      ...over,
    });
    expect(await invokeWs(j1, 'castArtisticVote', voice('j1'))).toMatchObject({ ok: true });
    expect(await invokeWs(j2, 'castArtisticVote', voice('j1'))).toMatchObject({
      ok: false,
      error: { code: 'artistic_judge_forbidden' },
    });
    // Le vote lui est annoncé sans la voix du pair, comme les événements d'un conflit de révision
    const sheet = await invokeWs(j2, 'getArtisticBallot', {
      ...at,
      program: 'single',
      judgeId: 'j2',
    });
    const stale = await invokeWs(j2, 'castArtisticVote', voice('j2', { expectedRevision: 0 }));
    expect(stale).toMatchObject({ ok: false, error: { code: 'revision_conflict' } });
    expect(JSON.stringify(stale)).toContain('ArtisticVoteCast');
    expect(JSON.stringify(sheet)).toContain(incidentId);
    expect(JSON.stringify([sheet, stale])).not.toContain('against');
  });

  it('écrit au nom de son juge seulement ; journal : auteur jury:<juge>, aucune note des pairs lue', async () => {
    const codes = await openCodes();
    const s = await connect(await cookieOf(codes.j2));
    expect(await invokeWs(s, 'submitArtisticBallot', ballot('j2', 7))).toMatchObject({ ok: true });
    expect(await invokeWs(s, 'submitArtisticBallot', ballot('j1', 7))).toMatchObject({
      ok: false,
      error: { code: 'artistic_judge_forbidden' },
    });
    const events = (await call('getCompetitionEvents', { competitionId })).events.filter(
      (e: any) => e.type === 'ArtisticBallotSubmitted'
    );
    expect(events).toHaveLength(1);
    expect(events[0].author).toBe('jury:j2');
    await call('submitArtisticBallot', ballot('j1', 9));
    const state: any = await invokeWs(s, 'getArtisticState', { competitionId });
    expect(state.data.performances[0].score.judges.map((j: any) => j.judgeId)).toEqual(['j2']);
  });

  it('un code faux répété bloque l’IP (LoginGuard), même avec le bon code ensuite', async () => {
    const codes = await openCodes();
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await login('AAAAAAAAAA')).status);
    expect(statuses.slice(0, 5).every(c => c === 401)).toBe(true);
    expect(statuses.slice(5).every(c => c === 429)).toBe(true);
    expect((await login(codes.j1)).status).toBe(429);
  });

  it('cookie de 8 h ; débit limité par IP : 429 au-delà de 60 requêtes par minute', async () => {
    const codes = await openCodes();
    const set = (await login(codes.j1)).headers.get('set-cookie') ?? '';
    expect(set).toContain('Max-Age=28800');
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) statuses.push((await fetch(`${base}/api/jury/status`)).status);
    expect(statuses.slice(0, 55).every(c => c === 200)).toBe(true);
    expect(statuses[statuses.length - 1]).toBe(429);
  });

  it('aucun code dans les journaux de logs', async () => {
    const spy = vi.spyOn(logger, 'info');
    const codes = await openCodes();
    await login(codes.j1);
    await login('AAAAAAAAAA');
    expect(JSON.stringify(spy.mock.calls)).not.toContain(codes.j1);
    expect(JSON.stringify(spy.mock.calls)).not.toContain(codes.j2);
    spy.mockRestore();
  });

  it('page /jury/ : coquille en mémoire avec CSP', async () => {
    const page = await fetch(`${base}/jury/`);
    expect(page.status).toBe(200);
    expect(page.headers.get('content-security-policy')).toContain("script-src 'nonce-");
    expect(await page.text()).toMatch(/<script nonce="[^"]+" src="\/jury\/jury\.js">/);
  });
});

d('président qui ne note pas et présence (docs/adr/0127 § 8)', () => {
  const connected = async () =>
    (await call('getArtisticJuryAccessStatus', { competitionId })).connectedJudgeIds;

  it('il reçoit un code, entre, et lit la délibération : seules les notes des juges clos', async () => {
    await call('composeArtisticJury', { competitionId, judgeIds: ['j1', 'j2'], presidentId: 'P' });
    const codes = await openCodes();
    expect(Object.keys(codes)).toEqual(['j1', 'j2', 'P']);
    for (const j of ['j1', 'j2']) await call('submitArtisticBallot', ballot(j, 8));
    await call('closeArtisticBallot', {
      competitionId,
      performanceId: perf,
      program: 'single',
      judgeId: 'j1',
    });
    const s = await connect(await cookieOf(codes.P));
    expect(await invokeWs(s, 'getArtisticSeat', { competitionId })).toMatchObject({
      ok: true,
      data: { kind: 'judge', judgeId: 'P', president: true },
    });
    const view = await invokeWs(s, 'getArtisticDeliberation', {
      competitionId,
      performanceId: perf,
    });
    expect(view).toMatchObject({ ok: true });
    expect((view as any).data.judges.map((j: any) => [j.judgeId, j.scores !== null])).toEqual([
      ['j1', true],
      ['j2', false],
    ]);
    expect(await invokeWs(s, 'submitArtisticBallot', ballot('P', 8))).toMatchObject({
      ok: false,
      error: { code: 'artistic_judge_not_in_jury' },
    });
    expect(await connected()).toEqual(['P']);
  });

  it('président noteur ou absent : un code par juge, aucun de plus', async () => {
    expect(Object.keys(await openCodes())).toEqual(['j1', 'j2']);
    await call('composeArtisticJury', { competitionId, judgeIds: ['j1', 'j2'] });
    const codes = (await call('configureArtisticJuryAccess', { competitionId, regenerate: true }))
      .codes;
    expect(codes.map((c: any) => c.judgeId)).toEqual(['j1', 'j2']);
  });

  it('présence lue des sockets ouverts : un juge une fois, retiré au dernier socket fermé, rien au journal', async () => {
    const codes = await openCodes();
    const cookie = await cookieOf(codes.j2);
    // Connecté au sens du cookie seulement : aucun socket, donc absent
    expect(await connected()).toEqual([]);
    const revision = (await call('getCompetitionEvents', { competitionId })).revision;
    const first = await connect(cookie);
    const second = await connect(cookie);
    expect(await connected()).toEqual(['j2']);
    first.close();
    await vi.waitFor(() => expect((jury as any).nsp.sockets.size).toBe(1));
    expect(await connected()).toEqual(['j2']);
    second.close();
    await vi.waitFor(async () => expect(await connected()).toEqual([]));
    expect((await call('getCompetitionEvents', { competitionId })).revision).toBe(revision);
  });
});

d('révocation (docs/adr/0098 § 2)', () => {
  it('régénérer : l’ancien code, le jeton et le socket tombent ; le nouveau code ouvre', async () => {
    const first = await openCodes();
    const cookie = await cookieOf(first.j1);
    const s = await connect(cookie);
    const gone = new Promise<string>(r => s.once('disconnect', r));
    const next = (await call('configureArtisticJuryAccess', { competitionId, regenerate: true }))
      .codes;
    await gone;
    expect((await login(first.j1)).status).toBe(401);
    await expect(connect(cookie)).rejects.toThrow('auth_required');
    const fresh = next.find((c: any) => c.judgeId === 'j1').code;
    expect((await login(fresh)).status).toBe(200);
  });

  it('fermer l’espace : jetons et sockets tombent', async () => {
    const cookie = await cookieOf((await openCodes()).j1);
    const s = await connect(cookie);
    const gone = new Promise<string>(r => s.once('disconnect', r));
    await call('configureArtisticJuryAccess', { competitionId, enabled: false });
    await gone;
    await expect(connect(cookie)).rejects.toThrow('auth_required');
    expect((await login('AAAAAAAAAA')).status).toBe(403);
  });

  it('jury recomposé : codes et sessions invalidés', async () => {
    const codes = await openCodes();
    const cookie = await cookieOf(codes.j1);
    const s = await connect(cookie);
    const gone = new Promise<string>(r => s.once('disconnect', r));
    await call('composeArtisticJury', { competitionId, judgeIds: ['j1', 'j2', 'j3'] });
    await gone;
    expect((await login(codes.j1)).status).toBe(403);
    expect(jury.status().judgeIds).toEqual([]);
  });

  it('épreuve servie changée : le code ne vaut plus', async () => {
    const cookie = await cookieOf((await openCodes()).j1);
    const s = await connect(cookie);
    sessionId = 'autre-epreuve';
    expect(await invokeWs(s, 'getArtisticSeat', { competitionId })).toMatchObject({
      ok: false,
      error: { code: 'permission_denied' },
    });
    await expect(connect(cookie)).rejects.toThrow('auth_required');
  });

  it('arrêt du serveur : codes, jetons et sockets tombent', async () => {
    const codes = await openCodes();
    const cookie = await cookieOf(codes.j1);
    const s = await connect(cookie);
    const gone = new Promise<string>(r => s.once('disconnect', r));
    jury.detach();
    await gone;
    expect(jury.status()).toEqual({ enabled: false, judgeIds: [], connectedJudgeIds: [] });
    expect((await login(codes.j1)).status).toBe(403);
    await expect(connect(cookie)).rejects.toThrow('auth_required');
  });
});
