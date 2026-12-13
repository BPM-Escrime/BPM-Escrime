/**
 * Tests - état « poules lancées » (#1499)
 */

import { describe, it, expect, vi } from 'vitest';
import { MatchStatus, Pool } from '../../shared/types';
import {
  inferPoolsLaunched,
  launchedPrepDraftOf,
  poolPrepFreeze,
  tableauMatchCountOf,
  poolPreparationOf,
  startReprepare,
  poolsHaveScores,
  poolTabLock,
  poolsMatchFencers,
  preparedPoolsToRestore,
  scoredMatchesLost,
  shownPoolRound,
} from './poolLaunchState';

const pool = (matches: Array<Partial<{ status: MatchStatus; scoreA: number | null }>>): Pool =>
  ({
    id: 'p1',
    matches: matches.map(m => ({ status: MatchStatus.NOT_STARTED, scoreA: null, ...m })),
  }) as unknown as Pool;

describe('poolsHaveScores', () => {
  it('faux sans poule ou sans match saisi', () => {
    expect(poolsHaveScores([])).toBe(false);
    expect(poolsHaveScores([pool([{}, {}])])).toBe(false);
  });

  it("vrai dès qu'un match est saisi ou avancé", () => {
    expect(poolsHaveScores([pool([{}, { scoreA: 3 }])])).toBe(true);
    expect(poolsHaveScores([pool([{ status: MatchStatus.FINISHED }])])).toBe(true);
  });
});

describe('inferPoolsLaunched (anciennes sessions)', () => {
  it('faux en appel / préparation sans score', () => {
    expect(inferPoolsLaunched('checkin', [pool([{}])], [])).toBe(false);
    expect(inferPoolsLaunched('poolprep', [pool([{}])], undefined)).toBe(false);
  });

  it('vrai si phase postérieure, historique ou score saisi', () => {
    expect(inferPoolsLaunched('pools', [], [])).toBe(true);
    expect(inferPoolsLaunched('tableau', undefined, undefined)).toBe(true);
    expect(inferPoolsLaunched('checkin', [], [[pool([{}])]])).toBe(true);
    expect(inferPoolsLaunched('poolprep', [pool([{ scoreA: 1 }])], [])).toBe(true);
  });
});

describe('poolTabLock', () => {
  const base = { pools: [] as Pool[], poolHistory: [] as Pool[][], skipPoolPhase: false };

  it('tout verrouillé avant « Préparer les poules »', () => {
    expect(poolTabLock({ ...base, poolsLaunched: false })).toEqual({
      prepLocked: true,
      poolsLocked: true,
    });
  });

  it('Préparation libre une fois préparées, Poules libre une fois lancées', () => {
    const prepared = { ...base, pools: [pool([{}])] };
    expect(poolTabLock({ ...prepared, poolsLaunched: false })).toEqual({
      prepLocked: false,
      poolsLocked: true,
    });
    expect(poolTabLock({ ...prepared, poolsLaunched: true })).toEqual({
      prepLocked: false,
      poolsLocked: false,
    });
  });
});

describe('scoredMatchesLost (#1992)', () => {
  const withIds = (ids: string[], scored: boolean): Pool =>
    ({
      id: 'p',
      matches: ids.map(id => ({
        id,
        status: scored ? MatchStatus.FINISHED : MatchStatus.NOT_STARTED,
        scoreA: scored ? 5 : null,
      })),
    }) as unknown as Pool;

  it('mêmes matchs : rien de perdu', () => {
    expect(scoredMatchesLost([withIds(['a', 'b'], true)], [withIds(['a', 'b'], true)])).toBe(false);
  });
  it('matchs saisis remplacés : perdus', () => {
    expect(scoredMatchesLost([withIds(['a'], true)], [withIds(['x'], false)])).toBe(true);
  });
  it('matchs non saisis remplacés : rien de perdu', () => {
    expect(scoredMatchesLost([withIds(['a'], false)], [withIds(['x'], false)])).toBe(false);
  });
});

describe('poolsMatchFencers (#1992)', () => {
  const withFencers = (ids: string[]): Pool =>
    ({ id: 'p', fencers: ids.map(id => ({ id })), matches: [] }) as unknown as Pool;
  const f = (...ids: string[]) => ids.map(id => ({ id }));

  it('mêmes tireurs, ordre indifférent : inchangé', () => {
    expect(poolsMatchFencers([withFencers(['a', 'b']), withFencers(['c'])], f('c', 'a', 'b'))).toBe(
      true
    );
  });
  it('tireur pointé en plus ou en moins : modifié', () => {
    expect(poolsMatchFencers([withFencers(['a', 'b'])], f('a', 'b', 'c'))).toBe(false);
    expect(poolsMatchFencers([withFencers(['a', 'b'])], f('a'))).toBe(false);
  });
  it('sans poule : faux', () => {
    expect(poolsMatchFencers([], f('a'))).toBe(false);
  });
});

describe('préparation figée (docs/adr/0066)', () => {
  const launched = [{ id: 'p1', fencers: [], matches: [] }] as unknown as Pool[];
  const base = {
    poolsLaunched: true,
    relaunchPending: false,
    reprepare: false,
    pools: launched,
    tableauMatchCount: 0,
  };

  it('figée après le lancement, sauf repréparation ou retour par l’appel', () => {
    expect(poolPrepFreeze(base)).toEqual({ frozen: true, editable: true });
    expect(poolPrepFreeze({ ...base, reprepare: true }).frozen).toBe(false);
    expect(poolPrepFreeze({ ...base, relaunchPending: true }).frozen).toBe(false);
    expect(poolPrepFreeze({ ...base, poolsLaunched: false }).frozen).toBe(false);
    expect(poolPrepFreeze({ ...base, pools: [] }).frozen).toBe(false);
  });

  it('tableau généré : plus rien de modifiable', () => {
    expect(poolPrepFreeze({ ...base, tableauMatchCount: 3 })).toEqual({
      frozen: true,
      editable: false,
    });
  });

  it('brouillon de la vue figée : critères enregistrés, sinon défauts de la vue', () => {
    const separation = [{ key: 'byNation' as const, enabled: true }];
    const prep = { poolCount: 1, minPerPool: 4, maxPerPool: 6, separation };
    expect(launchedPrepDraftOf(launched, prep)).toEqual({
      pools: launched,
      poolCount: 1,
      criteria: separation,
    });
    expect(launchedPrepDraftOf(launched, undefined).criteria).toEqual([]);
  });

  it('réglages envoyés au lancement : clé et activation seulement', () => {
    expect(
      poolPreparationOf({
        poolCount: 2,
        minPerPool: 5,
        maxPerPool: 7,
        criteria: [{ key: 'byClub', enabled: true, label: 'Club' } as never],
      })
    ).toEqual({
      poolCount: 2,
      minPerPool: 5,
      maxPerPool: 7,
      separation: [{ key: 'byClub', enabled: true }],
    });
  });
});

describe('« Repréparer » (docs/adr/0066 § 3)', () => {
  const prep = { poolCount: 2, minPerPool: 4, maxPerPool: 6, separation: [] };
  const scored = [
    { id: 'p1', fencers: [], matches: [{ status: MatchStatus.FINISHED, scoreA: 5, scoreB: 2 }] },
  ] as unknown as Pool[];
  const deps = (pools: Pool[], answers: { scores?: boolean; confirm?: boolean }) => ({
    pools,
    preparation: prep,
    confirmScoresLoss: vi.fn(async () => answers.scores ?? true),
    confirmReprepare: vi.fn(async () => answers.confirm ?? true),
    setSizes: vi.fn(),
    open: vi.fn(),
  });

  it('sans score : confirmation, puis vue rééditable aux tailles lancées', async () => {
    const d = deps([], { confirm: true });
    expect(await startReprepare(d)).toBe(true);
    expect(d.confirmReprepare).toHaveBeenCalledTimes(1);
    expect(d.confirmScoresLoss).not.toHaveBeenCalled();
    expect(d.setSizes).toHaveBeenCalledWith(4, 6);
    expect(d.open).toHaveBeenCalledTimes(1);
  });

  it('scores saisis : l’alerte de perte des scores, refusée → rien', async () => {
    const d = deps(scored, { scores: false });
    expect(await startReprepare(d)).toBe(false);
    expect(d.confirmScoresLoss).toHaveBeenCalledTimes(1);
    expect(d.confirmReprepare).not.toHaveBeenCalled();
    expect(d.open).not.toHaveBeenCalled();
    expect(d.setSizes).not.toHaveBeenCalled();
  });

  it('« Annuler la repréparation » : retour à la vue figée', () => {
    const launched = [{ id: 'p1', fencers: [], matches: [] }] as unknown as Pool[];
    const s = {
      poolsLaunched: true,
      relaunchPending: false,
      pools: launched,
      tableauMatchCount: 0,
    };
    expect(poolPrepFreeze({ ...s, reprepare: true }).frozen).toBe(false);
    expect(poolPrepFreeze({ ...s, reprepare: false }).frozen).toBe(true);
  });

  it('tour clos (closePoolRound) : poules vidées, la préparation montre le tour suivant', () => {
    expect(
      poolPrepFreeze({
        poolsLaunched: false,
        relaunchPending: false,
        reprepare: false,
        pools: [],
        tableauMatchCount: 0,
      }).frozen
    ).toBe(false);
  });

  it('tableau d’un autre groupe séparé ou consolante : préparation figée (ADR-0024, ADR-0066 §2)', () => {
    const m = [{}];
    // Groupe affiché sans tableau, autre groupe tiré
    const other = tableauMatchCountOf([], [], {
      A: { tableauMatches: [] },
      B: { tableauMatches: m },
    });
    expect(other).toBe(1);
    expect(tableauMatchCountOf([], [{ matches: m }], undefined)).toBe(1);
    expect(tableauMatchCountOf([], [], {})).toBe(0);
    const launched = [{ id: 'p1', fencers: [], matches: [] }] as unknown as Pool[];
    const s = { poolsLaunched: true, relaunchPending: false, reprepare: false, pools: launched };
    expect(poolPrepFreeze({ ...s, tableauMatchCount: other }).editable).toBe(false);
  });
});

describe('tour suivant non tiré (SM11, journée CD44 n°2)', () => {
  const round1 = [pool([{ status: MatchStatus.FINISHED }])];

  it('preparedPools : tour 1 sans historique seulement', () => {
    expect(preparedPoolsToRestore(undefined, round1)).toBe(round1);
    expect(preparedPoolsToRestore({ currentPoolRound: 1, poolHistory: [] }, round1)).toBe(round1);
    expect(preparedPoolsToRestore({ currentPoolRound: 2, poolHistory: [round1] }, round1)).toEqual(
      []
    );
    // Historique sans tour (état incohérent) : rien non plus
    expect(preparedPoolsToRestore({ currentPoolRound: 1, poolHistory: [round1] }, round1)).toEqual(
      []
    );
  });

  it('tour affiché : le tour courant s’il est tiré, sinon le précédent', () => {
    expect(shownPoolRound(2, { pools: [], poolsLaunched: false })).toBe(1);
    expect(shownPoolRound(2, { pools: round1, poolsLaunched: false })).toBe(2);
    expect(shownPoolRound(2, { pools: [], poolsLaunched: true })).toBe(2);
    expect(shownPoolRound(1, { pools: [], poolsLaunched: false })).toBe(1);
  });
});
