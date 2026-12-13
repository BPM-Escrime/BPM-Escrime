// @vitest-environment jsdom
/**
 * Tour suivant non tiré (SM11 de la journée CD44 n°2) : tour 1 joué et clos (PoolRoundClosed),
 * tour 2 jamais tiré (currentPoolRound 2, poolsLaunched false, pools vide). Les poules en base
 * d'une version précédente (`preparedPools` de getCompetitionState) sont celles du tour 1 : elles
 * ne doivent pas devenir les poules du tour 2 (docs/adr/0017 : l'écran ne fabrique pas d'état).
 */
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useCompetitionRestore } from './useCompetitionRestore';

const { state } = vi.hoisted(() => ({
  state: { restored: null as unknown, prepared: [] as unknown[] },
}));
vi.mock('./useCompetitionSession', () => ({
  useCompetitionSession: () => ({
    isLoaded: true,
    restoredState: state.restored,
    preparedPools: state.prepared,
  }),
  phaseFromNumber: (n: number) => (n === 0 ? 'checkin' : n === 2 ? 'pools' : undefined),
  phaseNumber: (p: string) => ({ checkin: 0, pools: 2 })[p] ?? 0,
}));

const round1Pool = {
  id: 'd41f6c68',
  number: 1,
  fencers: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
  matches: [{ id: 'm1', status: 'finished', scoreA: { value: 2 }, scoreB: { value: 4 } }],
  isComplete: true,
};

function run(restored: Record<string, unknown>) {
  state.restored = restored;
  state.prepared = [round1Pool];
  localStorage.clear();
  const setPools = vi.fn();
  const noop = vi.fn();
  renderHook(() =>
    useCompetitionRestore({
      competitionId: 'sm11',
      currentPhase: 'pools',
      setCurrentPhase: noop,
      setCurrentPoolRound: noop,
      pools: [],
      setPools,
      setPoolHistory: noop,
      setAppelHistory: noop,
      setOverallRanking: noop,
      setTableauMatches: noop,
      setFinalResults: noop,
      setConsolationBrackets: noop,
      setSkipPoolPhase: noop,
      setRankingValidated: noop,
      remoteArenaCount: 1,
      setRemoteArenaCount: noop,
      remoteStripStart: 1,
      setRapieresState: noop,
      setWavesState: noop,
      minFencersPerPool: 3,
      maxFencersPerPool: 7,
      setMinFencersPerPool: noop,
      setMaxFencersPerPool: noop,
      setPoolsLaunched: noop,
    } as unknown as Parameters<typeof useCompetitionRestore>[0])
  );
  return setPools;
}

describe('preparedPools et tour non tiré', () => {
  it('SM11 : tour 2 non tiré, les poules du tour 1 ne sont pas restaurées comme tour 2', () => {
    const setPools = run({
      currentPhase: 0,
      currentPoolRound: 2,
      poolsLaunched: false,
      pools: [],
      poolHistory: [[round1Pool]],
    });
    expect(setPools).not.toHaveBeenCalledWith([round1Pool]);
  });

  it('tour 1 sans historique : les poules d’une version précédente sont reprises', () => {
    const setPools = run({ currentPhase: 0, currentPoolRound: 1, pools: [], poolHistory: [] });
    expect(setPools).toHaveBeenCalledWith([round1Pool]);
  });
});
