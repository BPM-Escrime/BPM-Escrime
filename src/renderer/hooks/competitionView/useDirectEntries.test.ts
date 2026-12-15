// @vitest-environment jsdom
/**
 * Entrées directes lues par l'écran (docs/adr/0048) : tableau qui suit un tableau arrêté tiré
 * par le moteur, ordre d'entrée en blocs, entrées classées avec la phase atteinte.
 */
import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { FencerStatus, type Fencer, type Pool } from '../../../shared/types';
import type { FormulaV2 } from '../../../shared/domain/formula/formulaV2';
import type { TableauStageRecord } from '../../../shared/domain/tableau/tableauStage';
import { resultsRanking } from '../../../shared/domain/ranking/resultsRanking';
import { useDirectEntries } from './useDirectEntries';

const f = (n: number) =>
  ({ id: `f${n}`, ranking: n, lastName: `N${n}`, status: FencerStatus.CHECKED_IN }) as Fencer;
const fencers = Array.from({ length: 8 }, (_, i) => f(i + 1));
const formula: FormulaV2 = {
  version: 2,
  general: {},
  phases: [
    {
      kind: 'pool',
      id: 'p',
      sizeMin: 3,
      sizeMax: 3,
      maxScore: 5,
      timerSeconds: 180,
      qualification: { mode: 'all' },
      seeding: 'previous_round',
      boutOrder: 'fie',
    },
    {
      kind: 'tableau',
      id: 't1',
      maxScore: 15,
      timerSeconds: 540,
      thirdPlace: false,
      allPlaces: false,
      stopAt: 2,
    },
    {
      kind: 'tableau',
      id: 't2',
      maxScore: 15,
      timerSeconds: 540,
      thirdPlace: false,
      allPlaces: false,
      entries: [{ from: 'initial', ranks: { from: 1, to: 2 } }],
    },
  ],
};
const match = (round: number, a: Fencer, b: Fencer, seeds: [number, number]) => ({
  id: `${a.id}-${b.id}`,
  round,
  position: 0,
  fencerA: a,
  fencerB: b,
  scoreA: 15,
  scoreB: 3,
  winner: a,
  isBye: false,
  seedA: seeds[0],
  seedB: seeds[1],
});
const stage: TableauStageRecord = {
  kind: 'tableau',
  stopAt: 2,
  matches: [match(4, fencers[2], fencers[5], [1, 4]), match(4, fencers[3], fencers[4], [2, 3])],
  eliminated: [
    { fencerId: 'f5', round: 4, seed: 3 },
    { fencerId: 'f6', round: 4, seed: 4 },
  ],
};
const row = (x: Fencer, rank: number) => ({
  fencer: x,
  rank,
  victories: 0,
  defeats: 0,
  matchesPlayed: 0,
  touchesScored: 0,
  touchesReceived: 0,
  index: 0,
  ratio: 0,
});

describe('useDirectEntries (ADR-0048)', () => {
  it('tableau qui suit le tableau arrêté : entrées directes, puis restants à leur rang d’entrée', () => {
    const { result } = renderHook(() =>
      useDirectEntries({
        formula,
        fencers,
        entryOrder: fencers.map(x => x.id),
        pools: [] as Pool[],
        poolHistory: [],
        stageHistory: [stage],
        overallRanking: fencers.slice(2).map((x, i) => row(x, i + 1)),
        isLaserSabre: false,
      })
    );
    expect(result.current.entryTableau).toBe(true);
    const entries = result.current.tableauEntries!;
    expect(entries.plan.blocks[0].map(r => r.fencer.id)).toEqual(['f1', 'f2']);
    expect(entries.qualifiers?.map(r => r.fencer.id)).toEqual(['f3', 'f4']);
    expect([...result.current.laterIds]).toEqual(['f1', 'f2']);
  });

  it('ordre d’entrée de l’état (figé par le moteur) prime sur le rang d’entrée', () => {
    // Ex aequo tirés par le moteur : f8 et f7 en tête de l'ordre figé
    const frozen = ['f8', 'f7', ...fencers.slice(0, 6).map(x => x.id)];
    const { result } = renderHook(() =>
      useDirectEntries({
        formula,
        fencers,
        entryOrder: frozen,
        pools: [] as Pool[],
        poolHistory: [],
        stageHistory: [stage],
        overallRanking: fencers.slice(2).map((x, i) => row(x, i + 1)),
        isLaserSabre: false,
      })
    );
    expect(result.current.tableauEntries!.plan.blocks[0].map(r => r.fencer.id)).toEqual([
      'f8',
      'f7',
    ]);
    expect([...result.current.laterIds]).toEqual(['f8', 'f7']);
  });

  it('formule sans entrée directe : rien', () => {
    const plain = { ...formula, phases: formula.phases.slice(0, 1) };
    const { result } = renderHook(() =>
      useDirectEntries({
        formula: plain,
        fencers,
        entryOrder: undefined,
        pools: [],
        poolHistory: [],
        stageHistory: [],
        overallRanking: [],
        isLaserSabre: false,
      })
    );
    expect(result.current.entryTableau).toBe(false);
    expect(result.current.tableauEntries).toBeUndefined();
  });

  it('abandon d’un tireur issu du tour d’avant sur un tour abandonLast : placements de l’écran, dernier de la phase au classement final (ADR-0083)', () => {
    const round1 = formula.phases[0];
    const twoRounds: FormulaV2 = {
      ...formula,
      phases: [round1, { ...round1, id: 'p2', abandonLast: true } as FormulaV2['phases'][number]],
    };
    const abandoned = { ...fencers[0], status: FencerStatus.ABANDONED };
    const live = [abandoned, ...fencers.slice(1)];
    const pool = (id: string, xs: Fencer[]) =>
      ({ id, fencers: xs, matches: [] }) as unknown as Pool;
    const props = {
      formula: twoRounds,
      fencers: live,
      entryOrder: undefined,
      pools: [pool('b', [abandoned, fencers[1], fencers[2]])],
      poolHistory: [[pool('a', fencers.slice(0, 3)), pool('c', fencers.slice(3, 6))]],
      stageHistory: [],
      overallRanking: [],
      isLaserSabre: false,
    };
    const { result } = renderHook(() => useDirectEntries(props));
    expect(result.current.abandonLast.map(p => [[...p.phaseIds], p.lastIds])).toEqual([
      [['f1', 'f2', 'f3'], ['f1']],
    ]);
    // Classement final de l'écran (resultsRanking, comme CompetitionView) : f1 après f2 et f3,
    // devant les éliminés du tour d'avant
    const ranking = [abandoned, ...fencers.slice(1, 6)].map((x, i) => row(x, i + 1));
    const shown = resultsRanking({
      overallRanking: ranking,
      activeSplitGroup: null,
      stageHistory: [],
      splitHistory: [],
      abandonLast: result.current.abandonLast,
    });
    expect(shown.ranking.map(r => r.fencer.id)).toEqual(['f2', 'f3', 'f1', 'f4', 'f5', 'f6']);
    // Réglage absent : aucun placement
    const { result: plain } = renderHook(() =>
      useDirectEntries({
        ...props,
        formula: { ...twoRounds, phases: [round1, { ...round1, id: 'p2' }] },
      })
    );
    expect(plain.current.abandonLast).toEqual([]);
  });
});
