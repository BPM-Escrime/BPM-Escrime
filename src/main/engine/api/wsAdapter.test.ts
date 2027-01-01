/**
 * Adaptateur WebSocket du contrat (docs/adr/0020) : vrai serveur Socket.IO, analyseur RGPD du
 * serveur distant, base SQLite réelle. Lecture seule, épreuve du serveur seulement.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io, type Socket as ClientSocket } from 'socket.io-client';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/domain/formula/defaults';
import type { ApiEnvelope } from '../../../shared/api/client';
import { createPublicParser, setNameMasking } from '../../remote/publicDto';
import type { StationAccount } from '../../../shared/domain/stations/roles';
import type { CommandContext } from '../commands/context';
import type { AuditEntry } from '../../../shared/domain/stations/audit';
import { invokeEnvelope } from './ipcAdapter';
import { publishCompetitionEvent } from './events';
import {
  registerWsApi,
  wsAccountRefusal,
  wsRefusal,
  WS_API_EVENTS,
  WS_API_NAMESPACE,
  WS_MAX_ACCOUNT_SUBSCRIPTIONS,
  WS_MAX_SUBSCRIPTIONS,
} from './wsAdapter';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let ctx: CommandContext;
let competitionId: string;
let other: string;
let http: HttpServer;
let server: Server;
let url: string;
const clients: ClientSocket[] = [];
const auditLog: AuditEntry[] = [];
/** Comptes du multi-poste connus du serveur de test (jeton `acct:<id>`) */
const accounts = new Map<string, StationAccount>();

const newCompetition = (title: string) =>
  db.createCompetition({
    title,
    date: new Date('2026-12-06'),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: buildDefaultCompetitionSettings({
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
    }) as never,
  }).id;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => undefined };
  competitionId = newCompetition('Servie');
  other = newCompetition('Autre');
  db.addFencer(competitionId, {
    firstName: 'Léa',
    lastName: 'Dupont',
    license: 'L123',
    birthDate: new Date('2000-01-02'),
  } as never);
  http = createServer();
  server = new Server(http, { parser: createPublicParser(() => false) });
  registerWsApi(server.of(WS_API_NAMESPACE), ctx, {
    competitionId,
    authenticate: hs => {
      const token = String(hs.auth?.token ?? '');
      if (token === 'ok') return { kind: 'dtView' };
      return token.startsWith('acct:')
        ? { kind: 'account', accountId: token.slice(5), sessionId: 's1' }
        : null;
    },
    account: id => accounts.get(id) ?? null,
    audit: entry => auditLog.push(entry),
  });
  await new Promise<void>(r => http.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(http.address() as { port: number }).port}${WS_API_NAMESPACE}`;
});

afterEach(async () => {
  setNameMasking('full');
  accounts.clear();
  auditLog.length = 0;
  for (const c of clients.splice(0)) c.close();
  await new Promise<void>(r => server.close(() => r()));
  db.close();
});

/** Client connecté (ou refusé : message de connect_error) */
function connect(token = 'ok'): Promise<ClientSocket> {
  const c = io(url, { transports: ['websocket'], auth: { token }, reconnection: false });
  clients.push(c);
  return new Promise((resolve, reject) => {
    c.once('connect', () => resolve(c));
    c.once('connect_error', (e: Error) => reject(e));
  });
}

const call = (c: ClientSocket, name: string, input: unknown) =>
  new Promise<ApiEnvelope<any>>(r => c.emit(WS_API_EVENTS.invoke, name, input, r));

d('adaptateur WebSocket du contrat (docs/adr/0020)', () => {
  it('refuse une poignée de main sans jeton valide', async () => {
    await expect(connect('mauvais')).rejects.toThrow('auth_required');
  });

  it('sert une requête de lecture de l’épreuve du serveur', async () => {
    const c = await connect();
    const r = await call(c, 'getCompetition', { competitionId });
    expect(r).toMatchObject({ ok: true, data: { id: competitionId, title: 'Servie' } });
  });

  it('Vue DT : pas le poste local, ni referees du jury artistique ni refereeIds du journal (ADR-0127 § 8)', async () => {
    const local = async (name: string, input: object) => {
      const r = (await invokeEnvelope(ctx, name, { competitionId, ...input })) as ApiEnvelope<any>;
      if (!r.ok) throw new Error(r.error.code);
      return r.data;
    };
    const { referees } = await local('registerReferees', {
      referees: [{ lastName: 'Petit', firstName: 'Noé' }],
    });
    const link = [{ judgeId: 'j1', refereeId: referees[0].id }];
    await local('composeArtisticJury', { judgeIds: ['j1'], referees: link });
    expect((await local('getArtisticState', {})).jury.referees).toEqual(link);

    const c = await connect();
    const state = await call(c, 'getArtisticState', { competitionId });
    expect(state).toMatchObject({ ok: true, data: { jury: { judgeIds: ['j1'], referees: [] } } });
    const journal = await call(c, 'getCompetitionEvents', { competitionId });
    expect(journal).toMatchObject({ ok: true });
    expect(JSON.stringify(journal)).toContain('ArtisticJuryComposed');
    expect(JSON.stringify(journal)).not.toMatch(/refereeIds/);
  });

  it('Vue DT : décompte d’un vote artistique, jamais la voix d’un juge au journal (ADR-0127 § 11)', async () => {
    const local = async (name: string, input: object) => {
      const r = (await invokeEnvelope(ctx, name, { competitionId, ...input })) as ApiEnvelope<any>;
      if (!r.ok) throw new Error(r.error.code);
      return r.data;
    };
    await local('setArtisticProfile', { profileId: 'laser-asl-ffe-2026-2027' });
    await local('composeArtisticJury', { judgeIds: ['j1', 'j2'] });
    const { performanceId } = await local('registerArtisticPerformance', {
      title: 'A',
      fencerIds: [],
    });
    const fault = { performanceId, program: 'single', reason: 'late_call' };
    const { incidentId } = await local('openArtisticVote', fault);
    const voice = { performanceId, incidentId, judgeId: 'j1', choice: 'against' };
    await local('castArtisticVote', voice);

    const c = await connect();
    const journal = JSON.stringify(await call(c, 'getCompetitionEvents', { competitionId }));
    expect(journal).toContain('ArtisticVoteCast');
    expect(journal).not.toMatch(/choice|against/);
    const view = await call(c, 'getArtisticDeliberation', { competitionId, performanceId });
    expect((view as any).data.incidents[0].vote.tally).toEqual({ for: 0, against: 1, abstain: 0 });
    for (const [name, input] of [
      ['openArtisticVote', fault],
      ['castArtisticVote', voice],
    ] as const)
      expect(await call(c, name, { competitionId, ...input })).toMatchObject({
        ok: false,
        error: { code: 'permission_denied' },
      });
  });

  it('refuse commandes, autres épreuves et entrées sans épreuve (permission_denied)', async () => {
    const c = await connect();
    for (const [name, input] of [
      ['registerFencers', { competitionId, fencers: [{ lastName: 'X' }] }],
      ['getCompetition', { competitionId: other }],
      ['listCompetitions', {}],
    ] as const) {
      const r = await call(c, name, input);
      expect(r).toMatchObject({ ok: false, error: { code: 'permission_denied' } });
    }
    expect(db.getFencersByCompetition(competitionId)).toHaveLength(1);
  });

  it('même erreur que l’IPC : opération inconnue, entrée invalide', async () => {
    const c = await connect();
    for (const [name, input] of [
      ['nimporteQuoi', { competitionId }],
      ['getMatchHistory', { competitionId }],
    ] as const) {
      expect(await call(c, name, input)).toEqual(await invokeEnvelope(ctx, name, input));
    }
    expect((await call(c, 'getMatchHistory', { competitionId })).ok).toBe(false);
  });

  it('retire licence et date de naissance, masque les noms selon le réglage RGPD', async () => {
    setNameMasking('initials');
    const c = await connect();
    const r = await call(c, 'listFencers', { competitionId });
    expect(r.ok).toBe(true);
    const [f] = r.ok ? r.data : [];
    expect(f).not.toHaveProperty('license');
    expect(f).not.toHaveProperty('birthDate');
    expect(f.lastName).not.toBe('Dupont');
    // L'IPC garde les données complètes
    const ipc = await invokeEnvelope(ctx, 'listFencers', { competitionId });
    expect(ipc.ok && (ipc.data as any[])[0]).toMatchObject({ lastName: 'Dupont', license: 'L123' });
  });

  it('abonnement : événements de l’épreuve, désabonnement, libération à la déconnexion', async () => {
    const c = await connect();
    const events: unknown[] = [];
    c.on(WS_API_EVENTS.event, (id: string, e: unknown) => events.push([id, e]));
    const ok = await new Promise<ApiEnvelope>(r =>
      c.emit(WS_API_EVENTS.subscribe, 's1', 'onCompetitionEvents', { competitionId }, r)
    );
    expect(ok).toEqual({ ok: true, data: null });
    const denied = await new Promise<ApiEnvelope>(r =>
      c.emit(WS_API_EVENTS.subscribe, 's2', 'onCompetitionEvents', {}, r)
    );
    expect(denied).toMatchObject({ ok: false, error: { code: 'permission_denied' } });

    publishCompetitionEvent({ type: 'fencers:changed', competitionId });
    publishCompetitionEvent({ type: 'fencers:changed', competitionId: other });
    await vi.waitFor(() => expect(events).toHaveLength(1));
    expect(events[0]).toEqual(['s1', { type: 'fencers:changed', competitionId }]);

    c.emit(WS_API_EVENTS.unsubscribe, 's1');
    await call(c, 'getCompetition', { competitionId }); // ordre garanti : désabonnement traité
    publishCompetitionEvent({ type: 'fencers:changed', competitionId });
    await call(c, 'getCompetition', { competitionId });
    expect(events).toHaveLength(1);
  });

  it('wsRefusal : seuls les droits de lecture passent', () => {
    expect(wsRefusal('getCompetitionState', { competitionId }, competitionId)).toBeNull();
    expect(wsRefusal('getCompetitionTimeline', { competitionId }, competitionId)).toBeNull();
    // Requête sans épreuve dans son schéma : refusée, même avec un competitionId ajouté
    expect(wsRefusal('getMatchCards', { competitionId, matchId: 'm1' }, competitionId)?.code).toBe(
      'permission_denied'
    );
    expect(wsRefusal('getCardsByMatchIds', { matchIds: [] }, competitionId)?.code).toBe(
      'permission_denied'
    );
    expect(wsRefusal('recordScore', { competitionId }, competitionId)?.code).toBe(
      'permission_denied'
    );
    expect(wsRefusal('inconnue', {}, competitionId)).toBeNull();
  });
});

d('adaptateur WebSocket : comptes du multi-poste (docs/adr/0029, lot 3)', () => {
  const assistant = (competitionIds: string[] = []) => {
    accounts.set('a1', { id: 'a1', role: 'assistant', competitionIds });
    return connect('acct:a1');
  };

  it('ne voit que les épreuves de ses portées (ADR-0029, amendée le 2026-12-15)', async () => {
    const c = await assistant([competitionId]);
    expect(await call(c, 'getCompetition', { competitionId })).toMatchObject({ ok: true });
    expect(await call(c, 'getCompetition', { competitionId: other })).toMatchObject({
      ok: false,
      error: { code: 'scope_denied' },
    });
    const list = await call(c, 'listCompetitions', {});
    expect(list.ok).toBe(true);
    expect((list as { data: { id: string }[] }).data.map(x => x.id)).toEqual([competitionId]);
  });

  it("l'avancement des épreuves est filtré comme la liste", async () => {
    const c = await assistant([competitionId]);
    const r = await call(c, 'listCompetitionProgress', {});
    expect(r.ok).toBe(true);
    expect((r as { data: { competitionId: string }[] }).data.map(x => x.competitionId)).toEqual([
      competitionId,
    ]);
  });

  it.each([
    'getMatchTimeline',
    'getPoolSignatures',
    'getFencerStats',
    'getFencerHistory',
    'getMatchCards',
    'getCardsByMatchIds',
    'getTableauSignatures',
    'getSeasonRanking',
  ])('%s est refusé à un compte à portée limitée (lecture sans épreuve)', async name => {
    const c = await assistant([competitionId]);
    expect(await call(c, name, {})).toMatchObject({ ok: false, error: { code: 'scope_denied' } });
  });

  it('sans épreuve désignée (portée station), voit toutes les épreuves de la journée', async () => {
    const c = await assistant([]);
    expect(await call(c, 'getCompetition', { competitionId: other })).toMatchObject({
      ok: true,
      data: { id: other },
    });
    const list = await call(c, 'listCompetitions', {});
    expect((list as { data: { id: string }[] }).data.map(x => x.id)).toEqual(
      expect.arrayContaining([competitionId, other])
    );
  });

  it('pointe dans ses épreuves, au journal au nom du compte (source station)', async () => {
    const c = await assistant([competitionId]);
    const [fencer] = db.getFencersByCompetition(competitionId);
    const r = await call(c, 'checkIn', { competitionId, fencers: [fencer.id], present: true });
    expect(r.ok).toBe(true);
    const events = db.eventLog.getSince(competitionId);
    const last = events[events.length - 1];
    expect(last).toMatchObject({ source: 'station', author: 'a1@s1' });
  });

  it('refuse hors portée, l’orchestration sans bail et les fonctions du poste', async () => {
    const c = await assistant([competitionId]);
    const [fencer] = db.getFencersByCompetition(competitionId);
    const cases: [string, unknown, string][] = [
      ['checkIn', { competitionId: other, fencers: [fencer.id], present: true }, 'scope_denied'],
      ['generatePools', { competitionId }, 'permission_denied'],
      ['registerFencers', { competitionId, fencers: [{ lastName: 'X' }] }, 'permission_denied'],
      ['listStationAccounts', {}, 'permission_denied'],
      ['getRemoteSession', { competitionId }, 'permission_denied'],
    ];
    for (const [name, input, code] of cases) {
      expect(await call(c, name, input)).toMatchObject({ ok: false, error: { code } });
    }
    expect(db.getFencersByCompetition(competitionId)).toHaveLength(1);
  });

  it('plafond des abonnements : 20 sans compte, celui d’une application avec compte (#2727)', async () => {
    const subscribe = (c: ClientSocket, id: string) =>
      new Promise<ApiEnvelope>(r =>
        c.emit(WS_API_EVENTS.subscribe, id, 'onCompetitionEvents', { competitionId }, r)
      );
    const fill = async (c: ClientSocket, n: number) => {
      for (let i = 0; i < n; i++) expect((await subscribe(c, `s${i}`)).ok).toBe(true);
    };
    // Vue DT : une page, quelques abonnements
    const dt = await connect();
    await fill(dt, WS_MAX_SUBSCRIPTIONS);
    expect(await subscribe(dt, 'plus')).toMatchObject({
      ok: false,
      error: { code: 'invalid_input' },
    });
    // Compte (poste client) : un écran d'épreuve en ouvre une quinzaine, plus de 20 au total
    expect(WS_MAX_ACCOUNT_SUBSCRIPTIONS).toBeGreaterThan(WS_MAX_SUBSCRIPTIONS);
    const station = await assistant();
    await fill(station, WS_MAX_ACCOUNT_SUBSCRIPTIONS);
    expect(await subscribe(station, 'plus')).toMatchObject({
      ok: false,
      error: { code: 'invalid_input' },
    });
  });

  it('compte supprimé : appel refusé, socket fermé', async () => {
    const c = await assistant();
    accounts.delete('a1');
    const closed = new Promise<void>(r => c.once('disconnect', () => r()));
    expect(await call(c, 'getCompetition', { competitionId })).toMatchObject({
      ok: false,
      error: { code: 'permission_denied' },
    });
    await closed;
  });

  it('wsAccountRefusal : bail exigé pour la structure (DT d’épreuve), poste jamais servi', () => {
    const dt: StationAccount = { id: 'd', role: 'competitionDirector', competitionIds: [] };
    expect(wsAccountRefusal('generatePools', { competitionId }, dt, 's')?.code).toBe(
      'lease_required'
    );
    expect(wsAccountRefusal('recordScore', { competitionId }, dt, 's')).toBeNull();
    expect(wsAccountRefusal('getCompetition', { competitionId: 42 }, dt, 's')?.code).toBe(
      'permission_denied'
    );
    const admin: StationAccount = { id: 'x', role: 'admin', competitionIds: [] };
    expect(wsAccountRefusal('getStationSettings', {}, admin, 's')?.code).toBe('permission_denied');
  });

  it('wsAccountRefusal : rôles, portées et retraits du compte v2 pèsent (ADR-0054 §§ 2-4)', () => {
    const base = { id: 'v', role: 'assistant' as const, competitionIds: [] };
    // retrait explicite : l'emporte sur le rôle
    const withdrawn = {
      ...base,
      roleIds: ['assistant'],
      directGrants: [
        {
          id: 'r',
          kind: 'revoke' as const,
          permission: 'checkin:write' as const,
          scope: { type: 'station' as const },
          at: '2026-12-15T10:00:00.000Z',
          by: 'a0',
        },
      ],
    };
    expect(wsAccountRefusal('checkIn', { competitionId }, base, 's')).toBeNull();
    expect(wsAccountRefusal('checkIn', { competitionId }, withdrawn, 's')?.code).toBe(
      'permission_denied'
    );
    // portée d'arène seule : pas d'accès à une épreuve entière
    const arenaOnly = {
      ...base,
      roleIds: ['assistant'],
      scopes: [{ type: 'arena' as const, id: '1' }],
    };
    expect(wsAccountRefusal('checkIn', { competitionId }, arenaOnly, 's')).not.toBeNull();
  });

  it('refus d’un compte consigné au journal de sécurité, sans entrée ni nom (ADR-0054 § 8)', async () => {
    const c = await assistant([competitionId]);
    await call(c, 'checkIn', { competitionId: other, fencers: ['Jean Dupont'], present: true });
    expect(auditLog).toHaveLength(1);
    expect(auditLog[0]).toMatchObject({
      session: 's1',
      command: 'checkIn',
      permission: 'checkin:write',
      scope: `competition:${other}`,
      decision: 'scope_denied',
    });
    expect(JSON.stringify(auditLog)).not.toContain('Dupont');
    // un appel autorisé ne laisse aucune ligne
    auditLog.length = 0;
    await call(c, 'checkIn', { competitionId, fencers: [], present: true });
    expect(auditLog).toEqual([]);
  });

  it('refus lease_required consigné au journal de sécurité (ADR-0054 § 8)', async () => {
    accounts.set('d1', { id: 'd1', role: 'competitionDirector', competitionIds: [competitionId] });
    const c = await connect('acct:d1');
    const r = await call(c, 'generatePools', { competitionId });
    expect(r).toMatchObject({ ok: false, error: { code: 'lease_required' } });
    expect(auditLog).toHaveLength(1);
    expect(auditLog[0]).toMatchObject({
      account: 'd1',
      command: 'generatePools',
      scope: `competition:${competitionId}`,
      decision: 'lease_required',
    });
  });

  it('avis de toutes les épreuves : épreuve créée sur le serveur reçue par le client (#2720)', async () => {
    const c = await assistant([]);
    const events: unknown[] = [];
    c.on(WS_API_EVENTS.event, (id: string, e: unknown) => events.push([id, e]));
    const ok = await new Promise<ApiEnvelope>(r =>
      c.emit(WS_API_EVENTS.subscribe, 'all', 'onCompetitionEvents', {}, r)
    );
    expect(ok).toEqual({ ok: true, data: null });
    publishCompetitionEvent({ type: 'competitions:changed', competitionId: other });
    await vi.waitFor(() =>
      expect(events).toEqual([['all', { type: 'competitions:changed', competitionId: other }]])
    );
  });

  it('avis d’une épreuve hors des portées du compte : jamais relayé', async () => {
    const c = await assistant([competitionId]);
    const events: unknown[] = [];
    c.on(WS_API_EVENTS.event, (id: string, e: unknown) => events.push([id, e]));
    await new Promise<ApiEnvelope>(r =>
      c.emit(WS_API_EVENTS.subscribe, 'all', 'onCompetitionEvents', {}, r)
    );
    publishCompetitionEvent({ type: 'competitions:changed', competitionId: other });
    publishCompetitionEvent({ type: 'competitions:changed', competitionId });
    await vi.waitFor(() =>
      expect(events).toEqual([['all', { type: 'competitions:changed', competitionId }]])
    );
  });

  it('wsAccountRefusal : lecture sans épreuve servie, commande sans épreuve refusée (#2720)', () => {
    const a: StationAccount = { id: 'a', role: 'assistant', competitionIds: [competitionId] };
    expect(wsAccountRefusal('onCompetitionEvents', {}, a, 's')).toBeNull();
    expect(wsAccountRefusal('onCompetitionEvents', { competitionId: 42 }, a, 's')?.code).toBe(
      'permission_denied'
    );
    expect(wsAccountRefusal('recordScore', {}, a, 's')?.code).toBe('permission_denied');
  });
});
