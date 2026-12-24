/**
 * BPM - Escrime - Pool Management Hook
 * Gestion des poules, scores et classements
 * Licensed under GPL-3.0
 */

import { useState, useCallback, useMemo } from 'react';
import { Pool, Fencer, MatchStatus, PoolRanking } from '../../shared/types';
import { useToast } from '../components/Toast';
import {
  applyFencerForfeit,
  applyScoreToPool,
  buildMatchScores,
  buildPools,
  computeOverallRankingFor,
  computePoolRankingFor,
  MIN_FENCERS_FOR_POOLS,
} from '../../shared/domain/pools/poolOrchestration';
import { useTranslation } from './useTranslation';
import { areAllPoolsComplete as allPoolsComplete } from '../../shared/domain/pools/poolCompletion';
import { closingRanking, overallPoolRanking } from '../../shared/domain/pools/roundSeeding';
import type { FormulaV2 } from '../../shared/domain/formula/formulaV2';

interface UsePoolManagementProps {
  isLaserSabre: boolean;
  /** Score max des poules du tour `round` (1 = 1er), lu par phase dans la formule (ADR-0036) */
  poolMaxScoreFor: (round: number) => number;
  showToast: ReturnType<typeof useToast>['showToast'];
  /** Formule enregistrée : classement de clôture de chaque tour, tour seul ou cumul (#2735) */
  formula?: FormulaV2;
}

export const usePoolManagement = ({
  isLaserSabre,
  poolMaxScoreFor,
  showToast,
  formula,
}: UsePoolManagementProps) => {
  const { t } = useTranslation();
  const [pools, setPools] = useState<Pool[]>([]);
  const [poolHistory, setPoolHistory] = useState<Pool[][]>([]);
  // Appel figé de chaque tour terminé (#1051) — non resynchronisé avec les tireurs
  const [appelHistory, setAppelHistory] = useState<Fencer[][]>([]);
  const [currentPoolRound, setCurrentPoolRound] = useState(1);
  const [overallRanking, setOverallRanking] = useState<PoolRanking[]>([]);

  // Helper pour calculer le classement selon le type
  const computePoolRanking = useCallback(
    (pool: Pool) => computePoolRankingFor(pool, isLaserSabre),
    [isLaserSabre]
  );

  const computeOverallRanking = useCallback(
    (poolsList: Pool[]) => computeOverallRankingFor(poolsList, isLaserSabre),
    [isLaserSabre]
  );

  // Classement multi-tours (#1051) : clôture du dernier tour (tour seul ou cumul, #2735), puis
  // éliminés des tours précédents ; même fonction que le moteur
  const computeOverallRankingAllRounds = useCallback(
    (currentPools: Pool[], extraHistory?: Pool[][]) =>
      overallPoolRanking({
        formula,
        current: currentPools,
        history: extraHistory ?? poolHistory,
        isLaserSabre,
      }),
    [poolHistory, formula, isLaserSabre]
  );

  // Classement de clôture du tour `round` (1 = 1er) : tour seul ou cumul des tours d'avant (#2735)
  const computeRoundRanking = useCallback(
    (round: number, roundPools: Pool[]) =>
      closingRanking({
        formula,
        round: round - 1,
        pools: roundPools,
        before: poolHistory.slice(0, Math.max(0, round - 1)),
        isLaserSabre,
      }),
    [poolHistory, formula, isLaserSabre]
  );

  // Classement global courant mémoïsé — recalculé seulement quand pools ou poolHistory change
  const currentOverallRanking = useMemo(
    () => computeOverallRankingAllRounds(pools),
    // computeOverallRankingAllRounds suit poolHistory et isLaserSabre
    [pools, computeOverallRankingAllRounds]
  );

  // Générer les poules
  // round > 1 : nouveau tirage d'un tour suivant (historique conservé)
  const generatePools = useCallback(
    (checkedInFencers: Fencer[], round = 1) => {
      if (checkedInFencers.length < MIN_FENCERS_FOR_POOLS) {
        showToast(
          `Il faut au moins ${MIN_FENCERS_FOR_POOLS} tireurs pointés pour créer les poules.`,
          'warning'
        );
        return null;
      }

      // Tirage partagé avec la couche domaine (MCP, #1880)
      const generatedPools = buildPools(checkedInFencers, {
        poolMaxScore: poolMaxScoreFor(round),
        round,
        newId: () => crypto.randomUUID(),
        now: () => new Date(),
        random: Math.random,
      });

      setPools(generatedPools);
      if (round > 1) {
        setOverallRanking(computeOverallRankingAllRounds(generatedPools));
      } else {
        setCurrentPoolRound(1);
        setPoolHistory([]);
        setOverallRanking(computeOverallRanking(generatedPools));
      }

      showToast(`${generatedPools.length} poules créées avec succès`, 'success');
      return generatedPools;
    },
    [poolMaxScoreFor, computeOverallRanking, computeOverallRankingAllRounds, showToast]
  );

  // Mettre à jour un score
  const updateScore = useCallback(
    (
      poolIndex: number,
      matchIndex: number,
      scoreA: number,
      scoreB: number,
      winnerOverride?: 'A' | 'B',
      specialStatus?: 'abandon' | 'forfait' | 'exclusion',
      /** Égalité sans V : le tireur prioritaire (tirage avant la minute supplémentaire) gagne (#1442) */
      priority?: 'A' | 'B',
      /** Correction après tirage du tableau : motif pour le journal des scores (#1996) */
      correction?: string,
      /** Exclusion sur carton noir : motif posé par le moteur (recordScore, docs/adr/0016) */
      _blackCard?: boolean,
      /** Correction : tableau retiré par le moteur (recordScore, docs/adr/0017) */
      _rebuildTableau?: boolean
    ) => {
      setPools(prevPools => {
        const updatedPools = [...prevPools];
        // Scores, statut et classement partagés avec la couche domaine (MCP, #1880)
        const scored = applyScoreToPool(
          updatedPools[poolIndex],
          matchIndex,
          buildMatchScores(scoreA, scoreB, winnerOverride, specialStatus, priority),
          isLaserSabre,
          new Date()
        );
        const pool = correction
          ? {
              ...scored,
              matches: scored.matches.map((m, i) =>
                i === matchIndex
                  ? { ...m, correction: { reason: correction, at: new Date().toISOString() } }
                  : m
              ),
            }
          : scored;

        updatedPools[poolIndex] = pool;

        // Recalculer le classement général (tous les tours cumulés)
        const newOverallRanking = computeOverallRankingAllRounds(updatedPools);
        setOverallRanking(newOverallRanking);

        return updatedPools;
      });
    },
    [isLaserSabre, computeOverallRankingAllRounds]
  );

  // Annuler un match terminé pour le remettre à NOT_STARTED
  const cancelMatch = useCallback(
    (poolIndex: number, matchIndex: number) => {
      setPools(prevPools => {
        const updatedPools = [...prevPools];
        const pool = { ...updatedPools[poolIndex] };
        const match = { ...pool.matches[matchIndex] };

        match.scoreA = null;
        match.scoreB = null;
        match.status = MatchStatus.NOT_STARTED;
        match.updatedAt = new Date();

        pool.matches = [...pool.matches];
        pool.matches[matchIndex] = match;
        pool.updatedAt = new Date();
        pool.ranking = computePoolRanking(pool);
        pool.isComplete = false;

        updatedPools[poolIndex] = pool;

        const newOverallRanking = computeOverallRankingAllRounds(updatedPools);
        setOverallRanking(newOverallRanking);

        return updatedPools;
      });
    },
    [computePoolRanking, computeOverallRankingAllRounds]
  );

  const resetMatch = useCallback(
    (poolIndex: number, matchIndex: number) => {
      setPools(prevPools => {
        const updatedPools = [...prevPools];
        const pool = { ...updatedPools[poolIndex] };
        const match = { ...pool.matches[matchIndex] };

        match.scoreA = null;
        match.scoreB = null;
        match.status = MatchStatus.NOT_STARTED;
        match.updatedAt = new Date();

        pool.matches = [...pool.matches];
        pool.matches[matchIndex] = match;
        pool.updatedAt = new Date();
        pool.ranking = computePoolRanking(pool);
        pool.isComplete = false;

        updatedPools[poolIndex] = pool;

        const newOverallRanking = computeOverallRankingAllRounds(updatedPools);
        setOverallRanking(newOverallRanking);

        return updatedPools;
      });
    },
    [computePoolRanking, computeOverallRankingAllRounds]
  );

  // Clôturer le tour courant (#1051) : archivé dans l'historique, nouveau tirage à faire
  // après l'appel du tour suivant (generatePools(fencers, round)).
  // `appelSnapshot` : appel du tour clôturé, conservé pour consultation / export.
  const nextPoolRound = useCallback(
    (appelSnapshot?: Fencer[]) => {
      if (pools.length === 0) return;
      const history = [...poolHistory, pools];
      setPoolHistory(history);
      if (appelSnapshot) {
        setAppelHistory(prev => {
          const next = prev.slice(0, history.length - 1);
          next[history.length - 1] = appelSnapshot;
          return next;
        });
      }
      setPools([]);
      setCurrentPoolRound(history.length + 1);
      setOverallRanking(computeOverallRankingAllRounds([], history));
    },
    [pools, poolHistory, computeOverallRankingAllRounds]
  );

  // Vérifier si toutes les poules sont complètes
  // Règle unique écran / moteur (#1979, lot 4)
  const areAllPoolsComplete = useCallback(() => allPoolsComplete(pools), [pools]);

  // Obtenir les statistiques des poules
  const getPoolStats = useCallback(() => {
    const totalMatches = pools.reduce((sum, pool) => sum + pool.matches.length, 0);
    const completedMatches = pools.reduce(
      (sum, pool) => sum + pool.matches.filter(m => m.status === MatchStatus.FINISHED).length,
      0
    );

    return {
      totalPools: pools.length,
      totalMatches,
      completedMatches,
      completionRate: totalMatches > 0 ? (completedMatches / totalMatches) * 100 : 0,
    };
  }, [pools]);

  // Forfait/abandon/exclusion d'un tireur sur ses matchs non disputés, à l'affichage seulement
  // (hors moteur). Le retrait de l'épreuve, son instantané et son annulation sont écrits par
  // withdrawFencer / reinstateFencer (docs/adr/0016, 0024)
  const handleFencerForfeit = useCallback(
    async (fencerId: string, status: 'abandon' | 'forfait' | 'exclusion') => {
      // --- Statut propagé, matchs restants perdus : logique partagée (MCP, #1880) ---
      setPools(prevPools => {
        const { pools: updatedPools, modifiedCount } = applyFencerForfeit(
          prevPools,
          fencerId,
          status,
          isLaserSabre,
          new Date()
        );

        // Recalculer le classement général (tous les tours cumulés)
        setOverallRanking(computeOverallRankingAllRounds(updatedPools));
        if (modifiedCount > 0) {
          showToast(t('plural.matches_not_played', { count: modifiedCount, status }), 'success');
        }

        return updatedPools;
      });
    },
    [isLaserSabre, computeOverallRankingAllRounds, showToast, t]
  );

  const syncFencersToPool = useCallback((updatedFencers: Fencer[]) => {
    if (updatedFencers.length === 0) return;
    const fencerMap = new Map(updatedFencers.map(f => [f.id, f]));

    const syncPools = (poolList: Pool[]): Pool[] =>
      poolList.map(pool => ({
        ...pool,
        fencers: pool.fencers.map(f => fencerMap.get(f.id) ?? f),
        matches: pool.matches.map(match => ({
          ...match,
          fencerA: match.fencerA
            ? (fencerMap.get(match.fencerA.id) ?? match.fencerA)
            : match.fencerA,
          fencerB: match.fencerB
            ? (fencerMap.get(match.fencerB.id) ?? match.fencerB)
            : match.fencerB,
        })),
      }));

    setPools(prev => (prev.length === 0 ? prev : syncPools(prev)));
    setPoolHistory(prev => (prev.length === 0 ? prev : prev.map(round => syncPools(round))));
  }, []);

  return {
    pools,
    setPools,
    poolHistory,
    setPoolHistory,
    appelHistory,
    setAppelHistory,
    currentPoolRound,
    setCurrentPoolRound,
    overallRanking,
    setOverallRanking,
    generatePools,
    updateScore,
    resetMatch,
    cancelMatch,
    nextPoolRound,
    areAllPoolsComplete,
    getPoolStats,
    computePoolRanking,
    computeOverallRanking,
    computeOverallRankingAllRounds,
    computeRoundRanking,
    currentOverallRanking,
    handleFencerForfeit,
    syncFencersToPool,
  };
};

export default usePoolManagement;
