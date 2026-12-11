/**
 * Tests - état « poules lancées » (#1499)
 */

import { describe, it, expect } from 'vitest';
import { MatchStatus, Pool } from '../../shared/types';
import {
  inferPoolsLaunched,
  launchedPrepDraftOf,
  poolPrepFreeze,
  poolPreparationOf,
  poolsHaveScores,
  poolTabLock,
  poolsMatchFencers,
  scoredMatchesLost,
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
