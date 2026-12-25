/**
 * arenaLeftHanded (#1439) : gaucher (A) rouge face à un droitier, armes olympiques.
 * Couleur réelle, indépendante de l'inversion de vue (`arena.swapped`).
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../mainWindowRef', () => ({ getSharedMainWindow: () => null }));

import {
  arenaLeftHanded,
  arenaTimerSeconds,
  broadcastArenaUpdate,
  publicArena,
  withMatchPhase,
  type ArenaBroadcastContext,
} from './arenaBroadcast';
import type { Arena, ArenaMatch } from '../../shared/types/remote';

const match = (a: string, b: string) =>
  ({ id: 'm1', fencerA: { handedness: a }, fencerB: { handedness: b } }) as unknown as ArenaMatch;

describe('arenaLeftHanded', () => {
  it('gaucher A contre droitier B : A rouge', () => {
    expect(arenaLeftHanded(match('L', 'R'), 'E')).toBe(true);
    expect(arenaLeftHanded(match('L', 'R'), 'F')).toBe(true);
    expect(arenaLeftHanded(match('L', 'R'), 'S')).toBe(true);
  });
  it('droitier A ou deux gauchers : placement de l’appel (A vert)', () => {
    expect(arenaLeftHanded(match('R', 'L'), 'E')).toBe(false);
    expect(arenaLeftHanded(match('L', 'L'), 'E')).toBe(false);
    expect(arenaLeftHanded(match('R', 'R'), 'E')).toBe(false);
  });
  it('arme non olympique ou pas de match : rien', () => {
    expect(arenaLeftHanded(match('L', 'R'), 'L')).toBe(false);
    expect(arenaLeftHanded(null, 'E')).toBe(false);
  });
});

describe('arenaTimerSeconds', () => {
  it('match de la consolante (ADR-0078) : durée du tableau ; match de poule : durée des poules', () => {
    expect(arenaTimerSeconds({ poolId: null }, 180, 540)).toBe(540);
    expect(arenaTimerSeconds({ id: 'plate-4-0' } as { poolId?: string }, 180, 540)).toBe(540);
    expect(arenaTimerSeconds({ poolId: 'p1' }, 180, 540)).toBe(180);
    expect(arenaTimerSeconds(null, 180, 540)).toBe(540);
  });
});

describe('broadcastArenaUpdate : heure annoncée de la piste (docs/adr/0079 §9)', () => {
  function setup(announced: unknown) {
    const emitted: Array<{ room: string; event: string; payload: Record<string, unknown> }> = [];
    const arena = { id: 'arena3', number: 3, currentMatch: null, status: 'idle' };
    const forArena = vi.fn(() => announced);
    const ctx = {
      arenaEventBuffer: new Map(),
      arenaMatchQueue: new Map(),
      arenaPhotoSentForMatch: new Map(),
      arenaRefereeSelected: new Map(),
      arenaScreenThemes: new Map(),
      arenaThemeOverrides: new Map(),
      arenas: new Map([['arena3', arena]]),
      EVENT_BUFFER_MAX: 50,
      EVENT_BUFFER_TTL_MS: 60_000,
      getArena: () => arena,
      getSessionReferees: () => [],
      announced: { forArena },
      io: {
        to: (room: string) => ({
          emit: (event: string, payload: Record<string, unknown>) =>
            emitted.push({ room, event, payload }),
        }),
      },
      notifyKioskData: vi.fn(),
      session: { competitionId: 'c1' },
      sessionBlackCardEnabled: false,
      sessionCardAnnounce: false,
      sessionCardCorrection: false,
      sessionMatches: [],
      sessionModernRules: false,
      sessionPoolTimerSeconds: 180,
      sessionRefereeFeatureEnabled: false,
      sessionRestSeconds: 0,
      sessionShowPhotos: false,
      sessionTableTimerSeconds: 540,
      sessionTheme: 'dark',
      sessionWeapon: 'E',
      sessionPoolMaxScore: 5,
      sessionTableMaxScore: 15,
      sessionCategory: null,
      cyranoHook: undefined,
    } as unknown as ArenaBroadcastContext;
    return { ctx, emitted, arena, forArena };
  }

  it('le bloc annoncé de l’arène part dans chaque mise à jour, pour la tablette et l’écran public', () => {
    const block = { kind: 'pool', index: 3, start: '2026-12-15T09:30:00.000Z' };
    const { ctx, emitted, arena, forArena } = setup(block);
    broadcastArenaUpdate(ctx, 'arena3', { arenaId: 'arena3', match: null, status: 'idle' });
    expect(forArena).toHaveBeenCalledWith(arena);
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toMatchObject({ room: 'arena:arena3', event: 'arena:arena3:update' });
    expect(emitted[0].payload.announced).toEqual(block);
  });

  it('sans version publiée : announced vaut null (rien à afficher)', () => {
    const { ctx, emitted } = setup(null);
    broadcastArenaUpdate(ctx, 'arena3', { arenaId: 'arena3', match: null, status: 'idle' });
    expect(emitted[0].payload).toHaveProperty('announced', null);
  });
});

describe('phase du match transmise aux écrans (#2846)', () => {
  const tableau = { id: '32-14', isTableau: true } as ArenaMatch;
  const poule = { id: 'p3-m1', poolId: 'uuid-pool-3' } as ArenaMatch;
  const sessionMatches = [{ id: 'p3-m1', poolNumber: 3 }];

  it('tableau : taille du tour ; poule : numéro connu de la session', () => {
    expect(withMatchPhase(tableau, sessionMatches)).toMatchObject({ id: '32-14', round: 32 });
    expect(withMatchPhase(poule, sessionMatches)).toMatchObject({ id: 'p3-m1', poolNumber: 3 });
    expect(withMatchPhase(null, sessionMatches)).toBeNull();
  });

  it('GET /api/arenas/:id : le match en cours porte sa phase, le mot de passe reste secret', () => {
    const arena = { id: 'arena1', password: 'x', currentMatch: tableau } as never;
    const out = publicArena(arena, sessionMatches);
    expect(out.currentMatch).toMatchObject({ round: 32 });
    expect(out).toMatchObject({ hasPassword: true });
    expect(out).not.toHaveProperty('password');
  });

  it('Socket.IO : la mise à jour part avec la phase', () => {
    const emitted: Array<Record<string, unknown>> = [];
    const arena = { id: 'arena1', number: 1, currentMatch: null, status: 'idle' };
    const ctx = {
      arenaEventBuffer: new Map(),
      arenaMatchQueue: new Map(),
      arenaPhotoSentForMatch: new Map(),
      arenaRefereeSelected: new Map(),
      arenaScreenThemes: new Map(),
      arenaThemeOverrides: new Map(),
      arenas: new Map([['arena1', arena]]),
      EVENT_BUFFER_MAX: 50,
      EVENT_BUFFER_TTL_MS: 60_000,
      getArena: () => arena,
      getSessionReferees: () => [],
      announced: { forArena: () => null },
      io: { to: () => ({ emit: (_e: string, p: Record<string, unknown>) => emitted.push(p) }) },
      notifyKioskData: vi.fn(),
      session: { competitionId: 'c1' },
      sessionMatches,
      sessionPoolTimerSeconds: 180,
      sessionTableTimerSeconds: 540,
      sessionWeapon: 'E',
      sessionPoolMaxScore: 5,
      sessionTableMaxScore: 15,
    } as unknown as ArenaBroadcastContext;
    broadcastArenaUpdate(ctx, 'arena1', { arenaId: 'arena1', match: poule, status: 'ready' });
    expect(emitted[0].match).toMatchObject({ poolNumber: 3 });
  });
});

describe('combat interrompu : état diffusé sans motif (docs/adr/0105)', () => {
  const held = {
    id: 'arena3',
    number: 3,
    status: 'in_progress',
    currentMatch: { id: 'm1' },
    interruption: { motive: 'material' },
    interruptionMatchId: 'm1',
  };

  it('API des arènes : `interrupted`, ni motif ni combat interrompu', () => {
    const out = publicArena(held as unknown as Arena, []);
    expect(out.interrupted).toBe(true);
    expect(JSON.stringify(out)).not.toContain('material');
    expect(out).not.toHaveProperty('interruptionMatchId');
  });

  it('diffusion en direct : booléen, puis interruption oubliée quand le combat change', () => {
    const arena = { ...held };
    const emitted: Array<Record<string, unknown>> = [];
    const none = new Map();
    const ctx = {
      arenaEventBuffer: new Map(),
      arenaPhotoSentForMatch: new Map(),
      arenaRefereeSelected: none,
      arenaScreenThemes: none,
      arenaThemeOverrides: none,
      EVENT_BUFFER_MAX: 50,
      EVENT_BUFFER_TTL_MS: 60_000,
      getArena: () => arena,
      getSessionReferees: () => [],
      announced: { forArena: () => null },
      io: { to: () => ({ emit: (_e: string, p: Record<string, unknown>) => emitted.push(p) }) },
      notifyKioskData: vi.fn(),
      session: null,
      sessionMatches: [],
    } as unknown as ArenaBroadcastContext;
    const update = () =>
      broadcastArenaUpdate(ctx, 'arena3', { arenaId: 'arena3', match: null, status: 'ready' });
    update();
    expect(emitted[0].interrupted).toBe(true);
    expect(JSON.stringify(emitted)).not.toContain('material');
    arena.currentMatch = { id: 'm2' };
    update();
    expect(emitted[1].interrupted).toBe(false);
    expect(arena.interruption).toBeNull();
  });
});
