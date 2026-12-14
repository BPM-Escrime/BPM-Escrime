/**
 * Poule dédoublée sur le serveur distant (docs/adr/0074 §8, lot 2 de #2714) : une arène par série,
 * tireur en piste, arène en attente puis relancée, arbitre de la série, liste de la tablette,
 * répartition des poules, créneau OPP2, déplacement sur N pistes.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getAppPath: () => '/opt/app', getPath: () => '/tmp', isPackaged: false },
  BrowserWindow: class {},
  dialog: { showOpenDialog: vi.fn(), showSaveDialog: vi.fn(), showMessageBox: vi.fn() },
  ipcMain: { handle: vi.fn(), on: vi.fn(), removeHandler: vi.fn() },
  net: { request: vi.fn() },
  safeStorage: { isEncryptionAvailable: () => false },
  screen: { getAllDisplays: () => [], getPrimaryDisplay: () => ({}) },
  session: { defaultSession: {} },
  shell: { openExternal: vi.fn() },
}));
vi.mock('fs', () => ({
  existsSync: vi.fn().mockReturnValue(false),
  mkdirSync: vi.fn(),
  readFileSync: vi.fn().mockReturnValue(''),
  readdirSync: vi.fn().mockReturnValue([]),
}));
vi.mock('socket.io', () => ({
  Server: vi.fn().mockImplementation(function () {
    return {
      on: vi.fn(),
      of: vi.fn(() => ({ use: vi.fn(), on: vi.fn(), disconnectSockets: vi.fn() })),
      emit: vi.fn(),
      to: vi.fn().mockReturnThis(),
    };
  }),
}));
vi.mock('http', () => ({
  createServer: vi
    .fn()
    .mockReturnValue({ listen: vi.fn(), close: vi.fn(), on: vi.fn(), once: vi.fn() }),
}));

// Score par la commande recordScore (#1980) : simulée, acceptée ; on vérifie ce qui lui part
const recordFinishedScore = vi.hoisted(() => vi.fn(() => ({ kind: 'accepted' as const })));
vi.mock('./scoreCommand', async orig => {
  const real = await orig<typeof import('./scoreCommand')>();
  return { ...real, recordFinishedScore, checkFinishedScore: () => ({ kind: 'accepted' }) };
});

import { RemoteScoreServer } from '../remoteScoreServer';
import type { Fencer } from '../../shared/types';
import { mockDb, makeReq, makeRes } from '../__tests__/remoteServerTestkit';
import { getArenaSlot } from './arenaSlot';
import { listWaitingWork, moveSplitPoolToArenas } from './stripHandover';
import { buildFencerSchedule } from './fencerSchedule';

const f = (id: string) => ({ id, firstName: id, lastName: id }) as Fencer;
const bout = (n: number, a: string, b: string, strip: number) => ({
  id: `m${n}`,
  poolId: 'p',
  number: n,
  strip,
  fencerA: f(a),
  fencerB: f(b),
  status: 'not_started',
});
// Poule de 4 sur les pistes 4 et 5 : créneaux de 2 matchs sans tireur commun (§2)
const BOUTS = [
  bout(1, 'a', 'b', 4),
  bout(2, 'c', 'd', 5),
  bout(3, 'a', 'c', 4),
  bout(4, 'b', 'd', 5),
  bout(5, 'a', 'd', 4),
  bout(6, 'b', 'c', 5),
];
const marker = { __poolFencers: true, poolId: 'p', poolNumber: 1, strip: 4, fencers: [] };

describe('poule dédoublée sur les arènes (docs/adr/0074 §8)', () => {
  let server: RemoteScoreServer;
  const s = () => server as any;
  const arena = (n: number) => s().arenas.get(`arena${n}`);
  const finish = (n: number) => {
    const id = arena(n).currentMatch.id;
    s().sessionMatchScores.set(id, { scoreA: 5, scoreB: 3, status: 'finished' });
    arena(n).currentMatch.status = 'finished';
    arena(n).status = 'finished';
  };
  function listOf(arenaId: string) {
    const stack = (s().app.router ?? s().app._router)?.stack ?? [];
    const handler = stack.find(
      (l: any) => l?.route?.path === '/api/arenas/:arenaId/matches' && l.route.methods?.get
    ).route.stack[0].handle;
    const res = makeRes();
    handler(makeReq({ params: { arenaId } }), res, vi.fn());
    return res.json.mock.calls[0][0].matches as Array<{ id: string; referee?: { id: string } }>;
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    server = new RemoteScoreServer(mockDb as any, 8066);
    mockDb.getCompetition.mockReturnValue({ id: 'comp-1', settings: {} });
    (mockDb as any).getPoolCount = vi.fn().mockReturnValue(1);
    (mockDb as any).getMatchesByPool = vi.fn().mockReturnValue([]);
    mockDb.getSessionState.mockReturnValue({
      pools: [{ id: 'p', strips: [4, 5], referees: [{ id: 'r4' }, { id: 'r5' }] }],
    });
    vi.spyOn(server as any, 'loadSessionReferees').mockReturnValue([
      { id: 'r4', name: 'QUATRE' },
      { id: 'r5', name: 'CINQ' },
    ]);
    await server.startSession('comp-1', 2, [marker, ...BOUTS.map(b => ({ ...b }))]);
  });

  it('démarrage : arènes étendues aux pistes de la poule, premier match de chaque série', () => {
    expect(s().session.strips).toHaveLength(5);
    expect(arena(4).currentMatch.id).toBe('m1');
    expect(arena(5).currentMatch.id).toBe('m2');
    expect(arena(1).currentMatch ?? null).toBeNull();
  });

  it('démarrage : premier match de chaque arène avec l’arbitre de sa série (§5)', () => {
    expect(arena(4).currentMatch.referee).toEqual({ id: 'r4', name: 'QUATRE' });
    expect(arena(5).currentMatch.referee).toEqual({ id: 'r5', name: 'CINQ' });
  });

  it('match chargé en séance : arbitre de sa série, pas la liste des arbitres de la poule (§5)', () => {
    finish(4);
    finish(5);
    server.loadNextMatch('arena4');
    server.loadNextMatch('arena5');
    expect(arena(4).currentMatch.referee).toEqual({ id: 'r4', name: 'QUATRE' });
    expect(arena(5).currentMatch.referee).toEqual({ id: 'r5', name: 'CINQ' });
  });

  it('liste de la tablette : la série de la piste, dans l’ordre des numéros', () => {
    expect(listOf('arena4').map(m => m.id)).toEqual(['m1', 'm3', 'm5']);
    expect(listOf('arena5').map(m => m.id)).toEqual(['m2', 'm4', 'm6']);
    expect(listOf('arena5')[0].referee?.id).toBe('r5');
  });

  it('tireur en piste ailleurs : l’arène attend, puis se relance quand l’autre finit', () => {
    finish(4);
    server.loadNextMatch('arena4');
    // m3 (a-c) et m5 (a-d) : c et d sont en piste sur l’arène 5 (m2 chargé, pas fini)
    expect(arena(4).currentMatch).toBeNull();
    expect(arena(4).waiting).toBe(true);
    expect(arena(4).activePoolId).toBe('p');
    // En attente : ni libre (tableau des pistes), ni poule terminée
    expect(server.hasArenaAssignment('arena4')).toBe(true);
    expect(arena(4).poolComplete).toBeUndefined();

    finish(5);
    server.loadNextMatch('arena5');
    // L’arène en attente passe d’abord, puis l’arène 5 prend le suivant libre de sa série
    expect(arena(4).currentMatch.id).toBe('m3');
    expect(arena(4).waiting).toBe(false);
    expect(arena(5).currentMatch.id).toBe('m4');
  });

  it('l’autre arène quitte son match sans le finir : l’arène en attente se relance', () => {
    finish(4);
    server.loadNextMatch('arena4');
    expect(arena(4).waiting).toBe(true);
    // Arène 5 : match suivant demandé sans finir m2 (c-d) → m4 (b-d) ; c sort de piste
    server.loadNextMatch('arena5');
    expect(arena(5).currentMatch.id).toBe('m4');
    expect(arena(4).currentMatch.id).toBe('m3');
    expect(arena(4).waiting).toBe(false);
  });

  it('l’autre arène libère son match (réassigné ailleurs) : l’arène en attente se relance', () => {
    finish(4);
    server.loadNextMatch('arena4');
    expect(arena(4).waiting).toBe(true);
    // m2 (c-d) réassigné sur la piste 1 : c et d y sont en piste dès qu’il est posé ;
    // l’arène 5 le libère, m4 (b-d) et m6 (b-c) attendent
    s().updateMatchArena('m2', 5, 1);
    expect(arena(1).currentMatch.id).toBe('m2');
    expect(arena(5).waiting).toBe(true);
    expect(arena(4).waiting).toBe(true);
    // m2 fini sur la piste 1 : les deux arènes en attente repartent, sans tireur en double
    finish(1);
    server.loadNextMatch('arena1');
    expect(arena(4).currentMatch.id).toBe('m3');
    expect(arena(5).currentMatch.id).toBe('m4');
    expect(arena(1).currentMatch).toBeNull();
  });

  it('match pas encore chargé réassigné sur une autre piste : arbitre de sa série (§5)', () => {
    // m6 (b-c, piste 5) n’est dans aucune arène : reconstruit depuis la séance
    s().updateMatchArena('m6', null, 1);
    expect(arena(1).currentMatch.id).toBe('m6');
    expect(arena(1).currentMatch.strip).toBe(5);
    expect(arena(1).currentMatch.referee).toEqual({ id: 'r5', name: 'CINQ' });
  });

  it('l’ordre « intelligent » du serveur ne s’applique pas : ordre des numéros de la série', () => {
    vi.spyOn(server as any, 'applySmartMatchOrder').mockImplementation((ms: any) =>
      [...ms].reverse()
    );
    expect(listOf('arena4').map(m => m.id)).toEqual(['m1', 'm3', 'm5']);
    expect(getArenaSlot(s().arenaQueueCtx, 'arena4')?.bouts.map(b => b.match.id)).toEqual([
      'm1',
      'm3',
      'm5',
    ]);
    finish(4);
    finish(5);
    server.loadNextMatch('arena5');
    expect(arena(5).currentMatch.id).toBe('m4');
  });

  it('score de fin de match : par recordScore, comme une poule ordinaire', () => {
    arena(5).currentMatch.scoreA = 5;
    arena(5).currentMatch.scoreB = 2;
    arena(5).status = 'in_progress';
    s().finishArenaMatch('arena5');
    expect(recordFinishedScore).toHaveBeenCalledWith(
      mockDb,
      expect.objectContaining({ competitionId: 'comp-1', matchId: 'm2', scoreA: 5, scoreB: 2 })
    );
  });

  it('un match bloqué attend : l’arène prend le suivant de sa série', () => {
    // Arène 5 sur m6 (b-c) au lieu de m2 : m3 (a-c) bloqué, m5 (a-d) jouable
    s().assignMatchToArena('arena5', { ...BOUTS[5], scoreA: 0, scoreB: 0, poolId: 'p' });
    finish(4);
    server.loadNextMatch('arena4');
    expect(arena(4).currentMatch.id).toBe('m5');
  });

  it('série jouée : l’arène se libère sans prendre les matchs de l’autre série', () => {
    for (const id of ['m1', 'm3', 'm5'])
      s().sessionMatchScores.set(id, { scoreA: 5, scoreB: 0, status: 'finished' });
    finish(4);
    server.loadNextMatch('arena4');
    expect(arena(4).currentMatch).toBeNull();
    expect(arena(4).waiting).toBeFalsy();
    expect(arena(5).currentMatch.id).toBe('m2');
  });

  it('répartition des poules en séance : les arènes de la poule ne sont pas libérées', () => {
    s().assignPools([
      { poolId: 'p', poolNumber: 1, strip: 4, matches: BOUTS.map(b => ({ ...b })) },
    ]);
    expect(arena(4).currentMatch.id).toBe('m1');
    expect(arena(5).currentMatch.id).toBe('m2');
  });

  it('pistes changées en séance (4-6) : la série suit sa nouvelle arène, créée au besoin (§4)', () => {
    s().assignPools([
      {
        poolId: 'p',
        poolNumber: 1,
        strip: 4,
        matches: BOUTS.map(b => ({ ...b, strip: b.strip === 5 ? 6 : 4 })),
      },
    ]);
    expect(s().session.strips).toHaveLength(6);
    expect(arena(4).currentMatch.id).toBe('m1');
    expect(arena(6).currentMatch.id).toBe('m2');
    expect(arena(5).currentMatch).toBeNull();
    expect(listOf('arena6').map(m => m.id)).toEqual(['m2', 'm4', 'm6']);
  });

  it('créneau OPP2 : la série de l’arène, avec sa piste', () => {
    const slot = getArenaSlot(s().arenaQueueCtx, 'arena5');
    expect(slot?.strip).toBe(5);
    expect(slot?.bouts.map(b => b.match.id)).toEqual(['m2', 'm4', 'm6']);
  });

  it('planning du tireur : la piste de chaque match', () => {
    const plan = buildFencerSchedule(
      'c',
      s().sessionMatches,
      [...s().arenas.values()].map((a: any) => ({
        number: a.number,
        activePoolId: a.activePoolId,
        currentMatchId: a.currentMatch?.id,
      }))
    );
    expect(plan?.matches.map(m => [m.matchId, m.arena])).toEqual([
      ['m2', 5],
      ['m3', 4],
      ['m6', 5],
    ]);
    // Avant m2 dans sa série : aucun ; m1 (autre série) ne compte pas
    expect(plan?.matchesBeforeNext).toBe(0);
  });

  it('tableau des pistes : la poule entière se déplace sur ses N nouvelles pistes', () => {
    for (const n of [1, 2]) s().arenas.get(`arena${n}`).currentMatch = null;
    // La poule n’a plus de piste : elle attend (arènes 4 et 5 libérées)
    for (const n of [4, 5]) {
      arena(n).currentMatch = null;
      arena(n).activePoolId = undefined;
    }
    const work = listWaitingWork(s().arenaQueueCtx).find(w => w.kind === 'pool');
    expect(work).toMatchObject({ kind: 'pool', poolId: 'p', strips: 2 });
    expect(moveSplitPoolToArenas(s().arenaQueueCtx, 'p', ['arena1', 'arena2'])).toBe(true);
    expect(arena(1).currentMatch.id).toBe('m1');
    expect(arena(2).currentMatch.id).toBe('m2');
    expect(listOf('arena2').map(m => m.id)).toEqual(['m2', 'm4', 'm6']);
  });
});

describe('poule ordinaire : créneau OPP2 inchangé (docs/adr/0074 §8)', () => {
  it('pas de piste de série dans le créneau', async () => {
    vi.clearAllMocks();
    const server = new RemoteScoreServer(mockDb as any, 8066);
    mockDb.getCompetition.mockReturnValue({ id: 'comp-1', settings: {} });
    mockDb.getSessionState.mockReturnValue(null);
    (mockDb as any).getPoolCount = vi.fn().mockReturnValue(1);
    vi.spyOn(server as any, 'loadSessionReferees').mockReturnValue([]);
    await server.startSession('comp-1', 2, [
      { ...marker, strip: 2 },
      ...BOUTS.map(b => ({ ...b, strip: 2 })),
    ]);
    const slot = getArenaSlot((server as any).arenaQueueCtx, 'arena2');
    expect(slot?.poolId).toBe('p');
    expect(slot && 'strip' in slot).toBe(false);
    expect(slot?.bouts).toHaveLength(6);
  });
});
