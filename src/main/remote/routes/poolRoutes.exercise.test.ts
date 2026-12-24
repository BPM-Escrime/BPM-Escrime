/**
 * Exercice de feuille de poule (#2500, docs/adr/0115) : proposé à la poule terminée d'un arbitre
 * en formation, corrigé en lecture seule sous l'authentification de la piste.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../signatureReset', () => ({ onPoolSignaturesReset: () => () => {} }));

import { registerPoolRoutes, type PoolRouteContext } from './poolRoutes';
import * as sheet from '../../../shared/domain/pools/sheetExercise';
import { Weapon } from '../../../shared/types';

type Handler = (req: unknown, res: unknown) => unknown;

function setup(opts: {
  trainees?: string[];
  role?: 'P' | 'A' | 'V';
  team?: boolean;
  finished?: boolean;
  auth?: boolean;
  signed?: boolean;
  weapon?: string;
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
  // Matchs officiels : état de session du moteur ; le serveur garde les siens (nombres nus)
  const official = [match];
  const ctx = {
    app,
    poolSignaturesCache: new Map(),
    poolFencersCache: new Map(),
    sessionMatches: [],
    sessionMatchScores: new Map([['m1', { scoreA: 1, scoreB: 5 }]]),
    arenas: new Map([['arena1', { activePoolId: 'p1' }]]),
    session: { competitionId: 'c1' },
    checkArenaAuth: () => opts.auth !== false,
    db: {
      getPoolFencers: () => fencers,
      getMatchesByPool: () => [match],
      getPoolSignatures: () => (opts.signed ? [{ fencerId: 'a', signatureData: 'x' }] : []),
      getSessionState: () => ({ pools: [{ id: 'p1', fencers, matches: official }] }),
      getCompetitionPools: () => [],
      getCompetition: () => ({
        isTeamEvent: opts.team,
        weapon: opts.weapon,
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
  return { data, check, writes, match };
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

  it('matchs officiels relus à chaque vérification : un score corrigé change la correction', () => {
    const s = setup({ trainees: ['r1'] });
    const answers = { cells: { 'a:b': 'V', 'b:a': '2' } };
    expect(s.check('p1', answers).json.wrong).not.toContain('c:b:a');
    s.match.scoreB = { value: 3, isVictory: false };
    expect(s.check('p1', answers).json.wrong).toContain('c:b:a');
  });

  it('Sabre Laser : classement Quest demandé à la correction', () => {
    const spy = vi.spyOn(sheet, 'checkSheetExercise');
    setup({ trainees: ['r1'], weapon: Weapon.LASER }).check();
    setup({ trainees: ['r1'], weapon: Weapon.EPEE }).check();
    expect(spy.mock.calls.map(c => c[2])).toEqual([true, false]);
    spy.mockRestore();
  });

  it('les signatures ne conditionnent pas l’exercice', () => {
    expect(setup({ trainees: ['r1'], signed: true }).data().exercise).toBe(true);
  });

  it('autre poule que celle de la piste : refusé', () => {
    expect(setup({ trainees: ['r1'] }).check('p2').status).toBe(404);
  });

  it('sans authentification de la piste : refusé', () => {
    expect(setup({ trainees: ['r1'], auth: false }).check().status).toBe(401);
  });
});
