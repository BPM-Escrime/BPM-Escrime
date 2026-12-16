// @vitest-environment jsdom
/**
 * Lancement des poules par le moteur (docs/adr/0017) : composition préparée envoyée telle quelle.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  plateAssigner,
  engineSeparation,
  poolComposition,
  tableauAssignmentsDiff,
  tableauScoreOps,
  usePoolsLaunch,
  usePoolWaveCommands,
  useScoreClear,
} from './usePoolsLaunch';
import { BpmClientProvider } from '../api/BpmClientContext';
import { ApiError, type BpmClient } from '../../shared/api/client';
import type { Pool } from '../../shared/types';

const showToast = vi.fn();
vi.mock('../components/Toast', () => ({ useToast: () => ({ showToast }) }));
vi.mock('./useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const pools = [
  {
    id: 'p1',
    number: 1,
    strip: 2,
    fencers: [{ id: 'a' }, { id: 'b' }],
    matches: [{ id: 'm1', fencerA: { id: 'b' }, fencerB: { id: 'a' } }],
  },
] as unknown as Pool[];

let call: ReturnType<typeof vi.fn>;
const setup = () =>
  renderHook(() => usePoolsLaunch('c1'), {
    wrapper: ({ children }) => (
      <BpmClientProvider client={{ call } as unknown as BpmClient}>{children}</BpmClientProvider>
    ),
  }).result;

beforeEach(() => {
  call = vi.fn(async () => ({}));
  showToast.mockClear();
});

describe('usePoolsLaunch', () => {
  it('composition : poule dédoublée, ses pistes (docs/adr/0074 §1)', () => {
    const [split] = poolComposition([{ ...pools[0], strips: [2, 3] }]);
    expect(split.strips).toEqual([2, 3]);
    expect(poolComposition([{ ...pools[0], strips: [2] }])[0]).not.toHaveProperty('strips');
  });

  it('composition : identifiants, piste, ordre des matchs', () => {
    expect(poolComposition(pools)).toEqual([
      {
        poolId: 'p1',
        number: 1,
        strip: 2,
        fencerIds: ['a', 'b'],
        matches: [{ matchId: 'm1', fencerAId: 'b', fencerBId: 'a' }],
      },
    ]);
  });

  it('composition : arbitres prévus avec rôle (P puis A), sans clé quand la poule n’en a pas', () => {
    const entry = (id: string, role: 'P' | 'A') => ({
      referee: { id, firstName: 'F', lastName: id },
      role,
      strip: 0,
    });
    const withReferees = [
      {
        ...pools[0],
        referees: [{ id: 'r1' }, { id: 'r2' }],
        refereeRoles: [entry('r1', 'P'), entry('r2', 'A')],
      },
      { ...pools[0], id: 'p2', number: 2, referees: [] },
    ] as unknown as Pool[];
    const [first, second] = poolComposition(withReferees);
    expect(first.referees).toEqual([
      { refereeId: 'r1', role: 'P', strip: 0 },
      { refereeId: 'r2', role: 'A', strip: 0 },
    ]);
    expect('refereeIds' in first).toBe(false);
    expect('referees' in second).toBe(false);
  });

  it('composition : brouillon sans refereeRoles, la liste complète part en refereeIds (le moteur donne les rôles)', () => {
    const [first] = poolComposition([
      { ...pools[0], referees: [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }] },
    ] as unknown as Pool[]);
    expect(first.refereeIds).toEqual(['r1', 'r2', 'r3']);
    // Aucun rôle posé par l'écran
    expect('referees' in first).toBe(false);
  });

  it('composition : poule dédoublée, sur chaque piste son P puis ses A (jamais P0, P1, A0, A1)', () => {
    const entry = (id: string, role: 'P' | 'A', strip: number) => ({
      referee: { id, firstName: 'F', lastName: id },
      role,
      strip,
    });
    const split = [
      {
        ...pools[0],
        strips: [3, 4],
        referees: [{ id: 'p0' }, { id: 'p1' }, { id: 'a0' }, { id: 'a1' }],
        refereeRoles: [
          entry('p0', 'P', 0),
          entry('p1', 'P', 1),
          entry('a0', 'A', 0),
          entry('a1', 'A', 1),
        ],
      },
    ] as unknown as Pool[];
    expect(poolComposition(split)[0].referees).toEqual([
      { refereeId: 'p0', role: 'P', strip: 0 },
      { refereeId: 'a0', role: 'A', strip: 0 },
      { refereeId: 'p1', role: 'P', strip: 1 },
      { refereeId: 'a1', role: 'A', strip: 1 },
    ]);
  });

  it('generatePools avec la composition, remplacement admis', async () => {
    expect(await setup().current(pools)).toBe('recorded');
    expect(call).toHaveBeenCalledWith('generatePools', {
      competitionId: 'c1',
      composition: poolComposition(pools),
      replace: true,
    });
  });

  it('ordre d’entrée provisoire (ADR-0048) : tirage du moteur, sans composition', async () => {
    expect(await setup().current(pools, { minPerPool: 5, maxPerPool: 7 })).toBe('recorded');
    expect(call).toHaveBeenCalledWith('generatePools', {
      competitionId: 'c1',
      minPerPool: 5,
      maxPerPool: 7,
      poolCount: 1,
      replace: true,
    });
  });

  it('ordre d’entrée de la préparation transmis (ADR-0048 amendée le 2026-12-11) : composition et tirage du moteur', async () => {
    const entryOrder = ['b', 'a'];
    expect(await setup().current(pools, undefined, entryOrder)).toBe('recorded');
    expect(call).toHaveBeenLastCalledWith('generatePools', {
      competitionId: 'c1',
      composition: poolComposition(pools),
      entryOrder,
      replace: true,
    });
    expect(await setup().current(pools, { minPerPool: 5, maxPerPool: 7 }, entryOrder)).toBe(
      'recorded'
    );
    expect(call).toHaveBeenLastCalledWith('generatePools', {
      competitionId: 'c1',
      minPerPool: 5,
      maxPerPool: 7,
      poolCount: 1,
      entryOrder,
      replace: true,
    });
  });

  it('réglages de la préparation (docs/adr/0066) : avec la composition, ou critères du tirage du moteur', async () => {
    const preparation = {
      poolCount: 1,
      minPerPool: 4,
      maxPerPool: 6,
      separation: [
        { key: 'byNation' as const, enabled: true },
        { key: 'byRanking' as const, enabled: true },
        { key: 'byClub' as const, enabled: false },
        { key: 'byLevel' as const, enabled: true },
      ],
    };
    await setup().current(pools, undefined, undefined, preparation);
    expect(call).toHaveBeenLastCalledWith('generatePools', {
      competitionId: 'c1',
      composition: poolComposition(pools),
      preparation,
      replace: true,
    });
    expect(engineSeparation(preparation)).toEqual(['byNation', 'byRanking']);
    await setup().current(pools, { minPerPool: 4, maxPerPool: 6 }, undefined, preparation);
    expect(call).toHaveBeenLastCalledWith('generatePools', {
      competitionId: 'c1',
      minPerPool: 4,
      maxPerPool: 6,
      poolCount: 1,
      separation: ['byNation', 'byRanking'],
      replace: true,
    });
  });

  it('hors moteur : local ; refus : message', async () => {
    call.mockRejectedValueOnce(new ApiError('unavailable', 'x'));
    expect(await setup().current(pools)).toBe('local');
    call.mockRejectedValueOnce(new ApiError('invalid_composition', 'Composition refusée'));
    expect(await setup().current(pools)).toBe('refused');
    expect(showToast).toHaveBeenCalledWith('pools.launch_failed', 'error');
  });
});

describe('usePoolWaveCommands', () => {
  const waves = () =>
    renderHook(() => usePoolWaveCommands('c1'), {
      wrapper: ({ children }) => (
        <BpmClientProvider client={{ call } as unknown as BpmClient}>{children}</BpmClientProvider>
      ),
    }).result;

  it('vague lancée et vagues arrêtées par le moteur', async () => {
    expect(await waves().current.launchWave(2)).toBe('recorded');
    expect(call).toHaveBeenCalledWith('launchPoolWave', { competitionId: 'c1', wave: 2 });
    expect(await waves().current.endWaves(true)).toBe('recorded');
    expect(call).toHaveBeenCalledWith('endPoolWaves', { competitionId: 'c1', ended: true });
  });

  it('hors moteur : local', async () => {
    call.mockRejectedValueOnce(new ApiError('unavailable', 'x'));
    expect(await waves().current.launchWave(1)).toBe('local');
  });
});

describe('useScoreClear', () => {
  const clear = () =>
    renderHook(() => useScoreClear('c1'), {
      wrapper: ({ children }) => (
        <BpmClientProvider client={{ call } as unknown as BpmClient}>{children}</BpmClientProvider>
      ),
    }).result;

  it('annulation par le moteur ; tour suivant joué : message traduit', async () => {
    expect(await clear().current('m1')).toBe('recorded');
    expect(call).toHaveBeenCalledWith('clearScore', { competitionId: 'c1', matchId: 'm1' });
    call.mockRejectedValueOnce(new ApiError('next_match_played', 'x'));
    expect(await clear().current('m1')).toBe('refused');
    expect(showToast).toHaveBeenCalledWith('tableauView.next_played', 'error');
  });
});

describe('tableauAssignmentsDiff', () => {
  const m = (over: Record<string, unknown> = {}) =>
    ({
      id: '8-0',
      round: 8,
      position: 0,
      fencerA: { id: 'a' },
      fencerB: { id: 'b' },
      scoreA: null,
      scoreB: null,
      winner: null,
      isBye: false,
      ...over,
    }) as never;

  it('piste ou arbitre changés seuls : affectations', () => {
    expect(tableauAssignmentsDiff([m()], [m({ arena: 4 })])).toEqual([
      { matchId: '8-0', strip: 4 },
    ]);
    expect(tableauAssignmentsDiff([m()], [m({ referee: { id: 'r1' } })])).toEqual([
      { matchId: '8-0', refereeId: 'r1' },
    ]);
    expect(tableauAssignmentsDiff([m()], [m()])).toEqual([]);
  });

  it('rôles changés (assistant, vidéo) : liste complète du match avec leurs rôles (ADR-0084)', () => {
    const entry = (id: string, role: 'P' | 'A' | 'V') => ({
      referee: { id, firstName: 'F', lastName: id },
      role,
      strip: 0,
    });
    const before = m({ referee: { id: 'r1' }, refereeRoles: [entry('r1', 'P')] });
    const after = m({
      referee: { id: 'r1' },
      refereeRoles: [entry('r1', 'P'), entry('r2', 'A'), entry('r3', 'V')],
    });
    expect(tableauAssignmentsDiff([before], [after])).toEqual([
      {
        matchId: '8-0',
        referees: [
          { refereeId: 'r1', role: 'P' },
          { refereeId: 'r2', role: 'A' },
          { refereeId: 'r3', role: 'V' },
        ],
      },
    ]);
  });

  it('autre changement (score, tireur) : null, écriture de l’écran', () => {
    expect(tableauAssignmentsDiff([m()], [m({ scoreA: 15, arena: 2 })])).toBeNull();
    expect(tableauAssignmentsDiff([m()], [])).toBeNull();
  });
});

describe('tableauScoreOps (retour arrière, remplissage automatique)', () => {
  const A = { id: 'a' };
  const B = { id: 'b' };
  const C = { id: 'c' };
  const D = { id: 'd' };
  const t = (round: number, position: number, over: Record<string, unknown> = {}) =>
    ({
      id: `${round}-${position}`,
      round,
      position,
      fencerA: null,
      fencerB: null,
      scoreA: null,
      scoreB: null,
      winner: null,
      isBye: false,
      ...over,
    }) as never;
  const empty = [t(4, 0, { fencerA: A, fencerB: B }), t(4, 1, { fencerA: C, fencerB: D }), t(2, 0)];
  const played = [
    t(4, 0, { fencerA: A, fencerB: B, scoreA: 15, scoreB: 3, winner: A }),
    t(4, 1, { fencerA: C, fencerB: D, scoreA: 7, scoreB: 7, winner: D }),
    t(2, 0, { fencerA: A, fencerB: D, scoreA: 15, scoreB: 9, winner: A }),
  ];

  it('remplissage : scores du premier tour vers la finale, vainqueur précisé sur égalité', () => {
    expect(tableauScoreOps(empty, played)).toEqual({
      clears: [],
      records: [
        { matchId: '4-0', scoreA: 15, scoreB: 3 },
        { matchId: '4-1', scoreA: 7, scoreB: 7, winner: 'B' },
        { matchId: '2-0', scoreA: 15, scoreB: 9 },
      ],
      assignments: [],
    });
  });

  it('retour arrière : annulations de la finale vers le premier tour', () => {
    expect(tableauScoreOps(played, empty)?.clears).toEqual(['2-0', '4-0', '4-1']);
  });

  it('statut spécial ou matchs différents : null', () => {
    expect(tableauScoreOps(empty, [...empty.slice(0, 2)])).toBeNull();
    const special = [
      t(4, 0, {
        fencerA: A,
        fencerB: B,
        winner: A,
        specialStatus: { fencerId: 'b', status: 'forfait' },
      }),
      empty[1],
      empty[2],
    ];
    expect(tableauScoreOps(empty, special)).toBeNull();
  });
});

describe('plateAssigner (ADR-0078)', () => {
  it('piste ou arbitre d’un match de la consolante : une commande assignMatches', () => {
    const assign = vi.fn().mockResolvedValue('recorded');
    plateAssigner(assign)!({ matchId: 'plate-2-0', strip: 3 });
    plateAssigner(assign)!({ matchId: 'F:plate-4-1', refereeId: 'r1' });
    expect(assign.mock.calls).toEqual([
      [{ matches: [{ matchId: 'plate-2-0', strip: 3 }] }],
      [{ matches: [{ matchId: 'F:plate-4-1', refereeId: 'r1' }] }],
    ]);
  });

  it('sans moteur : rien', () => {
    expect(plateAssigner(undefined)).toBeUndefined();
  });
});
