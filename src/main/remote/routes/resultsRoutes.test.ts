/**
 * Tests de la page publique des résultats : tours du tableau (#1858).
 */
import { describe, it, expect, vi } from 'vitest';
import { publicTableauRounds, registerResultsRoutes } from './resultsRoutes';

const f = (id: string) => ({ id, lastName: id.toUpperCase(), firstName: 'X', club: 'C' });

describe('publicTableauRounds (#1858)', () => {
  it('finale en premier, exempts exclus, score et vainqueur exposés', () => {
    const rounds = publicTableauRounds([
      {
        id: 'm1',
        round: 4,
        position: 1,
        fencerA: f('a'),
        fencerB: f('b'),
        winner: f('a'),
        scoreA: { value: 15 },
        scoreB: { value: 9 },
      },
      { id: 'm2', round: 4, position: 0, fencerA: f('c'), fencerB: null, isBye: true },
      { id: 'm3', round: 2, position: 0, fencerA: f('a'), fencerB: f('c'), status: 'not_started' },
    ] as never);
    expect(rounds.map(r => r.round)).toEqual([2, 4]);
    expect(rounds[1].matches).toHaveLength(1);
    expect(rounds[1].matches[0]).toMatchObject({
      scoreA: 15,
      scoreB: 9,
      winnerId: 'a',
      finished: true,
    });
    expect(rounds[0].matches[0]).toMatchObject({ finished: false, winnerId: null });
    expect(rounds[0].matches[0].fencerA).toEqual({
      id: 'a',
      lastName: 'A',
      firstName: 'X',
      club: 'C',
    });
  });

  it('sans tableau : liste vide', () => {
    expect(publicTableauRounds(undefined)).toEqual([]);
  });
});

describe('GET /api/competitions/:id/results-data : jour de l’épreuve', () => {
  it('expose le jour AAAA-MM-JJ enregistré (minuit UTC en base), sans décalage de fuseau', () => {
    const handlers: Record<string, (req: any, res: any) => unknown> = {};
    const ctx: any = {
      app: {
        get: (path: string, h: any) => {
          handlers[path] = h;
        },
        post: vi.fn(),
      },
      db: {
        getCompetition: () => ({
          id: 'c1',
          title: 'Open',
          date: new Date('2026-09-01T00:00:00.000Z'),
          weapon: 'E',
        }),
        getSessionState: () => null,
        getCompetitionPools: () => [],
      },
    };
    registerResultsRoutes(ctx);
    const res: any = { status: () => res, json: (b: unknown) => (res.body = b) };
    handlers['/api/competitions/:competitionId/results-data'](
      { params: { competitionId: 'c1' } },
      res
    );
    expect(res.body.competition.day).toBe('2026-09-01');
  });
});

/** Les deux routes transmettent l'épreuve : entrées directes et `abandonLast` (ADR-0083, #2824) */
describe('routes du classement final : épreuve transmise', () => {
  const competition = {
    id: 'c1',
    title: 'Open',
    date: new Date('2026-09-01T00:00:00.000Z'),
    weapon: 'E',
    settings: {
      formula: {
        version: 2,
        general: {},
        phases: [
          { kind: 'pool', id: 'q' },
          { kind: 'pool', id: 'n', abandonLast: true },
          { kind: 'tableau', id: 't' },
        ],
      },
    },
  };
  const gone = { ...f('a'), status: 'A' };
  const row = (x: unknown, rank: number) => ({ fencer: x, rank });
  const pool = { fencers: [gone, f('b'), f('c')], matches: [] };
  const state = {
    overallRanking: [row(gone, 1), row(f('b'), 2), row(f('c'), 3)],
    finalResults: [row(f('b'), 1)],
    poolHistory: [[pool]],
    pools: [pool],
    tableauMatches: [
      { id: 'm', round: 2, position: 0, fencerA: f('b'), fencerB: f('c'), winner: f('b') },
    ],
  };

  const call = (path: string) => {
    const handlers: Record<string, (req: any, res: any) => unknown> = {};
    const ctx: any = {
      app: { get: (p: string, h: any) => (handlers[p] = h), post: vi.fn() },
      session: { competitionId: 'c1' },
      arenas: new Map(),
      sessionMatchScores: new Map(),
      db: {
        getCompetition: () => competition,
        getSessionState: () => state,
        getFencersByCompetition: () => [gone, f('b'), f('c')],
        getCompetitionPools: () => [],
      },
    };
    registerResultsRoutes(ctx);
    const res: any = { status: () => res, json: (b: unknown) => (res.body = b) };
    handlers[path]({ params: { competitionId: 'c1' }, query: {} }, res);
    return res.body.finalResults.map((r: any) => r.fencer.id);
  };

  it('page publique et kiosque : abandon classé dernier de la phase', () => {
    expect(call('/api/competitions/:competitionId/results-data')).toEqual(['b', 'c', 'a']);
    expect(call('/api/bracket')).toEqual(['b', 'c', 'a']);
  });
});

describe('journal de piste : match de tableau', () => {
  it('lit les événements sous l’id en base, pas sous l’id de l’arène', () => {
    const handlers: Record<string, (req: any, res: any) => unknown> = {};
    const getMatchTimeline = vi.fn(() => [{ eventType: 'score_change' }]);
    registerResultsRoutes({
      app: { get: (path: string, h: any) => (handlers[path] = h), post: vi.fn() },
      arenas: new Map([['arena1', { currentMatch: { id: '2-0' } }]]),
      resolveDbMatchId: () => 'c1-2-0',
      db: { getMatchTimeline },
    } as any);
    const res: any = { json: (b: unknown) => (res.body = b) };
    handlers['/api/arena/:arenaId/current-match/events']({ params: { arenaId: 'arena1' } }, res);
    expect(getMatchTimeline).toHaveBeenCalledWith('c1-2-0');
    expect(res.body.events).toHaveLength(1);
  });
});
