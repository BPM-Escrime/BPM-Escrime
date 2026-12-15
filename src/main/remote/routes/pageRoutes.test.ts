import { describe, it, expect, vi } from 'vitest';
import type { RouteContext } from './context';
import { landingHtml, registerPageRoutes } from './pageRoutes';

type Handler = (req: unknown, res: unknown) => unknown;

/** Faux app Express : mémorise les handlers GET par chemin. */
function makeCtx(overrides: Partial<RouteContext> = {}) {
  const routes = new Map<string, Handler>();
  const app = {
    get: (path: string, h: Handler) => routes.set(path, h),
    post: (path: string, h: Handler) => routes.set(`POST ${path}`, h),
  };
  const ctx = {
    app,
    db: {},
    session: { competitionId: 'c1' },
    isTrainingMode: false,
    arenas: new Map([['arena1', { number: 1, activePoolId: 'p1', status: 'idle' }]]),
    sessionMatches: [
      {
        id: 'm1',
        number: 1,
        poolId: 'p1',
        fencerA: { id: 'a', lastName: 'Alpha' },
        fencerB: { id: 'b', lastName: 'Bravo' },
        status: 'not_started',
      },
    ],
    sessionMatchScores: new Map(),
    trainingHistory: [],
    sendHtmlFromMemory: vi.fn(),
    checkArenaAuth: vi.fn(() => true),
    hasAnyValidToken: vi.fn(() => true),
    announced: { schedule: vi.fn(() => null) },
    ...overrides,
  } as unknown as RouteContext;
  registerPageRoutes(ctx);
  return { routes, ctx };
}

/** Fausse réponse Express chaînable. */
function res() {
  const r = {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    status(code: number) {
      r.statusCode = code;
      return r;
    },
    json(body: unknown) {
      r.body = body;
      return r;
    },
    send(body: unknown) {
      r.body = body;
      return r;
    },
    set(key: string, value: string) {
      r.headers[key] = value;
      return r;
    },
    setHeader(key: string, value: string) {
      r.headers[key] = value;
    },
  };
  return r;
}

describe('page d’accueil du serveur distant', () => {
  it('langue de l’application ; français par défaut', () => {
    expect(landingHtml('en')).toContain('<html lang="en">');
    expect(landingHtml('de')).toContain('<html lang="de">');
    expect(landingHtml('zz')).toContain('<html lang="fr">');
  });
});

describe('registerPageRoutes (#1065)', () => {
  it('racine : page explicative au lieu de « Cannot GET / »', () => {
    const { routes } = makeCtx();
    const r = res();
    routes.get('/')!({}, r);
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain('serveur distant');
    expect(r.body).toContain('/arene1/arbitre');
    expect(r.headers['Content-Type']).toMatch(/text\/html/);
  });

  it('planning tireur : données de session via le contexte', () => {
    const { routes } = makeCtx();
    const r = res();
    routes.get('/api/public/fencers/:fencerId/schedule')!({ params: { fencerId: 'a' } }, r);
    expect(r.statusCode).toBe(200);
    expect((r.body as { next: { arena: number } }).next.arena).toBe(1);
  });

  it('planning tireur : poule annoncée de la dernière version publiée (docs/adr/0079 §9)', () => {
    const schedule = {
      competitionId: 'c1',
      version: 2,
      publishedAt: '2026-12-15T07:00:00.000Z',
      blocks: [
        {
          id: 'c1:pool:1',
          kind: 'pool' as const,
          index: 1,
          strips: [4],
          start: '2026-12-15T09:00:00.000Z',
          end: '2026-12-15T10:00:00.000Z',
        },
      ],
      event: null,
    };
    const pools = [{ id: 'p1', number: 1, fencers: [{ id: 'a' }, { id: 'b' }] }];
    const { routes } = makeCtx({
      announced: { schedule: () => schedule },
      db: {
        getSessionState: vi.fn(() => ({ pools })),
        getPhasesByCompetition: vi.fn(() => []),
        getPoolsByPhase: vi.fn(() => []),
        getTableauMatchesForExport: vi.fn(() => []),
      } as unknown as RouteContext['db'],
    } as Partial<RouteContext>);
    const r = res();
    routes.get('/api/public/fencers/:fencerId/schedule')!({ params: { fencerId: 'a' } }, r);
    expect((r.body as { announcedPool: unknown }).announcedPool).toEqual({
      number: 1,
      strips: [4],
      start: '2026-12-15T09:00:00.000Z',
    });
    // Sans version publiée : aucune heure
    const none = makeCtx({ announced: { schedule: () => null } } as Partial<RouteContext>);
    const r2 = res();
    none.routes.get('/api/public/fencers/:fencerId/schedule')!({ params: { fencerId: 'a' } }, r2);
    expect((r2.body as { announcedPool: unknown }).announcedPool).toBeNull();
  });

  it('planning tireur : matchs de tableau terminés lus en base', () => {
    const { routes } = makeCtx({
      db: {
        getTableauMatchesForExport: vi.fn(() => [
          {
            id: 'c1-t1',
            round: 8,
            position: 0,
            isBye: false,
            fencerA: { id: 'a', lastName: 'Alpha' },
            fencerB: { id: 'c', lastName: 'Charlie' },
            scoreA: 15,
            scoreB: 9,
            winner: { id: 'a' },
          },
        ]),
      } as unknown as RouteContext['db'],
    });
    const r = res();
    routes.get('/api/public/fencers/:fencerId/schedule')!({ params: { fencerId: 'a' } }, r);
    const body = r.body as { matches: Array<{ phase: string; round: number; victory: boolean }> };
    expect(body.matches.map(m => m.phase)).toEqual(['pool', 'tableau']);
    expect(body.matches[1]).toMatchObject({ round: 8, victory: true });
  });

  it('planning tireur : 404 inconnu, 400 identifiant invalide', () => {
    const { routes } = makeCtx();
    const r1 = res();
    routes.get('/api/public/fencers/:fencerId/schedule')!({ params: { fencerId: 'zz' } }, r1);
    expect(r1.statusCode).toBe(404);
    const r2 = res();
    routes.get('/api/public/fencers/:fencerId/schedule')!({ params: { fencerId: '../x' } }, r2);
    expect(r2.statusCode).toBe(400);
  });

  const SCHEDULE = {
    competitionId: 'c1',
    version: 2,
    publishedAt: '2026-12-15T08:00:00.000Z',
    blocks: [
      {
        id: 'c1:pool:1',
        kind: 'pool',
        index: 1,
        strips: [1, 2],
        start: '2026-12-15T09:00:00.000Z',
        end: '2026-12-15T10:00:00.000Z',
      },
    ],
    event: null,
  };

  it('horaire annoncé : null sans session ou en entraînement, jamais mis en cache (docs/adr/0079 §9)', () => {
    const r1 = res();
    makeCtx({ session: null }).routes.get('/api/public/announced-schedule')!({}, r1);
    expect(r1.body).toEqual({ schedule: null });
    expect(r1.headers['Cache-Control']).toBe('no-store');
    const schedule = vi.fn(() => SCHEDULE);
    const r2 = res();
    makeCtx({ isTrainingMode: true, announced: { schedule } } as Partial<RouteContext>).routes.get(
      '/api/public/announced-schedule'
    )!({}, r2);
    expect(r2.body).toEqual({ schedule: null });
    expect(schedule).not.toHaveBeenCalled();
  });

  it('horaire annoncé : la version publiée telle quelle, sans auteur', () => {
    const r = res();
    makeCtx({ announced: { schedule: () => SCHEDULE } } as Partial<RouteContext>).routes.get(
      '/api/public/announced-schedule'
    )!({}, r);
    const { schedule } = r.body as { schedule: Record<string, unknown> };
    expect(schedule).toEqual(SCHEDULE);
    expect(schedule).not.toHaveProperty('publishedBy');
  });

  it('plus de route /api/public/eta : la fin estimée a quitté le réseau (docs/adr/0079 §9)', () => {
    expect(makeCtx().routes.has('/api/public/eta')).toBe(false);
  });
});
