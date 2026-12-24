/**
 * Exercice de feuille de poule (#2500, docs/adr/0115) : proposé à la poule terminée d'un arbitre
 * en formation, corrigé en lecture seule sous l'authentification de la piste.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../signatureReset', () => ({ onPoolSignaturesReset: () => () => {} }));

import { registerPoolRoutes, type PoolRouteContext } from './poolRoutes';

type Handler = (req: unknown, res: unknown) => unknown;

function setup(opts: {
  trainees?: string[];
  role?: 'P' | 'A' | 'V';
  team?: boolean;
  finished?: boolean;
  auth?: boolean;
}) {
  const fencers = ['a', 'b'].map(id => ({ id, status: 'checked_in' }));
  const match = {
    id: 'm1',
    fencerA: fencers[0],
    fencerB: fencers[1],
    maxScore: 5,
    status: opts.finished === false ? 'not_started' : 'finished',
    scoreA: { value: 5, isVictory: true },
    scoreB: { value: 2, isVictory: false },
  };
  const routes = new Map<string, Handler>();
  const app = {
    get: (p: string, h: Handler) => routes.set(`get ${p}`, h),
    post: (p: string, h: Handler) => routes.set(`post ${p}`, h),
    put: vi.fn(),
    delete: vi.fn(),
    use: vi.fn(),
  };
  const writes = vi.fn();
  const ctx = {
    app,
    poolSignaturesCache: new Map(),
    poolFencersCache: new Map(),
    sessionMatches: [],
    sessionMatchScores: new Map(),
    arenas: new Map([['arena1', { activePoolId: 'p1' }]]),
    session: { competitionId: 'c1' },
    checkArenaAuth: () => opts.auth !== false,
    db: {
      getPoolFencers: () => fencers,
      getMatchesByPool: () => [match],
      getPoolSignatures: () => [],
      getCompetitionPools: () => [],
      getCompetition: () => ({
        isTeamEvent: opts.team,
        settings: { refereeing: { trainees: opts.trainees } },
      }),
      refereeAssignments: {
        listForTarget: () => [{ refereeId: 'r1', role: opts.role ?? 'P' }],
      },
      saveSessionState: writes,
      updateMatch: writes,
    },
  } as unknown as PoolRouteContext;
  registerPoolRoutes(ctx);
  const run = (key: string, body?: unknown) => {
    let status = 200;
    let json: any;
    const res = {
      status: (s: number) => ((status = s), res),
      json: (b: unknown) => ((json = b), res),
    };
    routes.get(key)!({ params: { arenaId: '1' }, headers: {}, body }, res);
    return { status, json };
  };
  const data = () => run('get /api/arenas/:arenaId/pool-data').json;
  const check = (poolId = 'p1', answers: unknown = {}) =>
    run('post /api/arenas/:arenaId/pool-exercise/check', { poolId, answers });
  return { data, check, writes };
}

describe('exercice de feuille de poule', () => {
  it.each(['P', 'A'] as const)('proposé : arbitre %s en formation', role => {
    expect(setup({ trainees: ['r1'], role }).data().exercise).toBe(true);
  });

  it.each([
    ['mode désactivé', {}],
    ['autre arbitre', { trainees: ['r2'] }],
    ['arbitre vidéo seul', { trainees: ['r1'], role: 'V' as const }],
    ['épreuve par équipes', { trainees: ['r1'], team: true }],
    ['poule non terminée', { trainees: ['r1'], finished: false }],
  ])('non proposé : %s', (_label, opts) => {
    const s = setup(opts);
    expect(s.data().exercise).toBeUndefined();
    expect(s.check().status).toBe(404);
  });

  it('rend les cases fausses seulement, sans rien écrire', () => {
    const s = setup({ trainees: ['r1'] });
    const { status, json } = s.check('p1', { cells: { 'a:b': 'V', 'b:a': '4' } });
    expect(status).toBe(200);
    expect(Object.keys(json)).toEqual(['wrong']);
    expect(json.wrong).toContain('c:b:a');
    expect(json.wrong).not.toContain('c:a:b');
    expect(s.writes).not.toHaveBeenCalled();
  });

  it('autre poule que celle de la piste : refusé', () => {
    expect(setup({ trainees: ['r1'] }).check('p2').status).toBe(404);
  });

  it('sans authentification de la piste : refusé', () => {
    expect(setup({ trainees: ['r1'], auth: false }).check().status).toBe(401);
  });
});
