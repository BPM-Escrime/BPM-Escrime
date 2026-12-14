// @vitest-environment jsdom
/**
 * Onglet affiché (docs/adr/0017) : appliqué au chargement de l'épreuve, jamais par une
 * relecture après une commande du moteur (l'onglet est un état d'interface du poste).
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useCompetitionRestore } from './useCompetitionRestore';
import { readPoolDraft, readPosteUiState } from './posteUiState';

const { state } = vi.hoisted(() => ({ state: { restored: null as unknown } }));
vi.mock('./useCompetitionSession', () => ({
  useCompetitionSession: () => ({ isLoaded: true, restoredState: state.restored }),
  phaseFromNumber: (n: number) =>
    ({ 2: 'pools', 5: 'tableau', 6: 'results' })[n as 2 | 5 | 6] ?? undefined,
  phaseNumber: (p: string) =>
    ({ checkin: 0, poolprep: 1, pools: 2, ranking: 3, tableau: 5, results: 6 })[p] ?? 0,
}));

function run(restored: Record<string, unknown>, overrides: Record<string, unknown> = {}) {
  state.restored = { pools: [{ id: 'p1' }], poolHistory: [], ...restored };
  const setCurrentPhase = vi.fn();
  const noop = vi.fn();
  const view = renderHook(() =>
    useCompetitionRestore({
      competitionId: 'c1',
      currentPhase: 'tableau',
      setCurrentPhase,
      currentPoolRound: 1,
      setCurrentPoolRound: noop,
      pools: [{ id: 'p1', number: 1 }],
      setPools: noop,
      poolHistory: [],
      setPoolHistory: noop,
      appelHistory: [],
      setAppelHistory: noop,
      overallRanking: [],
      setOverallRanking: noop,
      tableauMatches: [],
      setTableauMatches: noop,
      finalResults: [],
      setFinalResults: noop,
      consolationBrackets: [],
      setConsolationBrackets: noop,
      skipPoolPhase: false,
      setSkipPoolPhase: noop,
      setRankingValidated: noop,
      remoteArenaCount: 1,
      setRemoteArenaCount: noop,
      remoteStripStart: 1,
      setRemoteStripStart: noop,
      isRapieres: false,
      rapieresState: undefined,
      setRapieresState: noop,
      setWavesState: noop,
      minFencersPerPool: 5,
      maxFencersPerPool: 7,
      setMinFencersPerPool: noop,
      setMaxFencersPerPool: noop,
      poolsLaunched: true,
      setPoolsLaunched: noop,
      ...overrides,
    } as unknown as Parameters<typeof useCompetitionRestore>[0])
  );
  return Object.assign(setCurrentPhase, { rerender: view.rerender });
}

describe('onglet restauré (docs/adr/0017)', () => {
  it('chargement de l’épreuve : onglet de la session', () => {
    expect(run({ currentPhase: 2 })).toHaveBeenCalledWith('pools');
  });

  it('relecture après une commande : onglet du poste conservé', () => {
    expect(run({ currentPhase: 2, reloaded: true })).not.toHaveBeenCalled();
  });

  it('chargement : onglet du poste s’il ne devance pas la phase de l’épreuve', () => {
    localStorage.setItem('bellepoule-ui-c1', JSON.stringify({ tab: 'checkin' }));
    expect(run({ currentPhase: 5 })).toHaveBeenCalledWith('checkin');
    localStorage.setItem('bellepoule-ui-c1', JSON.stringify({ tab: 'tableau' }));
    expect(run({ currentPhase: 2 })).toHaveBeenCalledWith('pools');
    localStorage.clear();
  });

  it('épreuve terminée (phase relue 6) : poules → classement, classement validé (ADR-0073)', () => {
    localStorage.setItem('bellepoule-ui-c1', JSON.stringify({ tab: 'pools' }));
    const setRankingValidated = vi.fn();
    expect(run({ currentPhase: 6 }, { setRankingValidated })).toHaveBeenCalledWith('ranking');
    expect(setRankingValidated).toHaveBeenCalledWith(true);
    // Relecture après le dernier score : le DT reste sur les poules
    expect(run({ currentPhase: 6, reloaded: true })).not.toHaveBeenCalled();
    localStorage.clear();
  });

  it('second chargement complet (effets rejoués) : réglages du poste appliqués une seule fois', () => {
    localStorage.setItem('bellepoule-ui-c1', JSON.stringify({ tab: 'tableau' }));
    const setCurrentPhase = run({ currentPhase: 5 });
    expect(setCurrentPhase).toHaveBeenCalledWith('tableau');
    // État du poste réécrit avant que l'onglet restauré ne soit rendu (valeur d'avant)
    localStorage.setItem('bellepoule-ui-c1', JSON.stringify({ tab: 'checkin' }));
    state.restored = { pools: [{ id: 'p1' }], poolHistory: [], currentPhase: 5 };
    setCurrentPhase.rerender();
    expect(setCurrentPhase).toHaveBeenCalledTimes(1);
    localStorage.clear();
  });
});

describe('tailles min / max des poules (docs/adr/0066 §4)', () => {
  it('gardées par l’état du poste (PosteUiState), hors du brouillon de préparation', () => {
    run({ currentPhase: 1 });
    expect(readPosteUiState('c1')).toMatchObject({ minFencersPerPool: 5, maxFencersPerPool: 7 });
    expect(readPoolDraft('c1', 1)).toBeNull();
    localStorage.clear();
  });

  it('relues de l’état du poste au chargement, avant celles de la session', () => {
    localStorage.setItem(
      'bellepoule-ui-c1',
      JSON.stringify({ minFencersPerPool: 4, maxFencersPerPool: 8 })
    );
    const setMinFencersPerPool = vi.fn();
    const setMaxFencersPerPool = vi.fn();
    run(
      { currentPhase: 1, poolPrepParams: { minFencersPerPool: 6, maxFencersPerPool: 6 } },
      { setMinFencersPerPool, setMaxFencersPerPool }
    );
    expect(setMinFencersPerPool).toHaveBeenCalledWith(4);
    expect(setMaxFencersPerPool).toHaveBeenCalledWith(8);
    localStorage.clear();
  });
});
