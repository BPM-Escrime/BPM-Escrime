/**
 * BPM - Escrime - Préparation des poules : état et actions (#2200)
 * Licensed under GPL-3.0
 */
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Fencer, Pool } from '../../../shared/types';
import { calculateOptimalPoolCount } from '../../../shared/domain/pools/poolDistribution';
import {
  countConflicts,
  minConflicts,
  optimizePoolConflicts,
} from '../../../shared/utils/poolOptimizer';
import { poolPreparationOf, poolsLayoutKey } from '../poolLaunchState';
import { wavesSizeBounds } from '../../../shared/domain/pools/waves';
import { useUndoStack } from '../../hooks/useUndoStack';
import { useTranslation } from '../../hooks/useTranslation';
import { useToast } from '../Toast';
import { drawPools } from '../../../shared/domain/pools/poolDraw';
import { usePrepStrips } from '../pool/PrepPoolStrips';
import { usePrepReferees } from './usePrepReferees';
import {
  RESTORE_WINDOW_MINUTES,
  getActiveCriteria,
  getPoolConflicts,
  initialCriteria,
  isCriterionEnabled,
  keepRefereesByNumber,
  regeneratePoolMatches,
} from './poolPrepHelpers';
import type { PoolPrepViewProps, PoolStateSnapshot, SeparationCriterion } from './types';

export function usePoolPrep({
  fencers,
  competitionId: launchCompetitionId,
  refereePlanning = true,
  refereeingSettings,
  initialPools,
  maxScore,
  minFencersPerPool: initialMin = 5,
  maxFencersPerPool: initialMax = 7,
  arenaCount = 1,
  stripStart = 1,
  stripsPerPool = 1,
  onStripChange,
  poolsLaunched = false,
  frozen,
  onPoolsConfirm,
  onGoToPools,
  onSkipPools,
  onSettingsChange,
  onLaunchActionChange,
  customDistribution,
  levelRankOf,
  distribution,
  separationKeys,
  customMatchOrder,
  boutOrderMode = 'fie',
  draft,
  onDraftChange,
}: PoolPrepViewProps) {
  const { t } = useTranslation();
  // Préparation figée (docs/adr/0066) : répartition en lecture seule
  const locked = !!frozen;
  /** Tailles des poules lancées : bornes affichées quand les réglages sont inconnus */
  const launchedSizes = (initialPools ?? []).map(p => p.fencers.length);
  const stripRefereeEditable = !frozen || frozen.editable;
  const settingsUnknown = !!frozen && !frozen.preparation;
  const { showUndoToast } = useToast();
  // Brouillon pris à l'ouverture seulement (#1649)
  const [initialDraft] = useState(() => (draft && draft.pools.length > 0 ? draft : null));
  const [poolCount, setPoolCount] = useState<number>(initialDraft?.poolCount ?? 0);
  const [minFencersPerPool, setMinFencersPerPool] = useState<number>(initialMin);
  const [maxFencersPerPool, setMaxFencersPerPool] = useState<number>(initialMax);
  const [pools, setPools] = useState<Pool[]>(initialDraft?.pools ?? initialPools ?? []);
  // Vue figée : poules lancées telles que relues (piste, arbitres écrits par le moteur)
  useEffect(() => {
    if (frozen && initialPools?.length) setPools(initialPools);
  }, [frozen, initialPools]);
  const [draggedFencer, setDraggedFencer] = useState<{ fencer: Fencer; poolIndex: number } | null>(
    null
  );
  const [dropTarget, setDropTarget] = useState<{ poolIndex: number; index: number } | null>(null);

  const competitionId = refereePlanning ? launchCompetitionId : undefined;
  // Poules de niveau par rang (docs/adr/0081) : club, région et nation inactifs, non modifiables
  const byRank = distribution === 'byRank';
  const [separationCriteria, setSeparationCriteria] = useState<SeparationCriterion[]>(() =>
    initialCriteria({
      customDistribution,
      levelRankOf,
      distribution,
      separationKeys,
      initialDraft,
    })
  );

  // Empêche la réinitialisation si initialPools arrive en retard (async restore)
  const hasInitialized = useRef(initialDraft !== null);

  // Publie le brouillon à chaque modification (#1649)
  useEffect(() => {
    if (!hasInitialized.current) return;
    onDraftChange?.({
      pools,
      poolCount,
      criteria: separationCriteria.map(c => ({ key: c.key, enabled: c.enabled })),
    });
  }, [pools, poolCount, separationCriteria, onDraftChange]);

  // Pile d'annulation réutilisable (#1301)
  const undoStack = useUndoStack<PoolStateSnapshot>({
    windowMs: RESTORE_WINDOW_MINUTES * 60 * 1000,
  });
  const timeSinceLastChange = undoStack.elapsedSec;

  // Sauvegarder l'état actuel (avant action) dans la pile d'annulation
  const saveToHistory = () => {
    undoStack.record({
      pools: structuredClone(pools),
      poolCount,
      minFencersPerPool,
      maxFencersPerPool,
    });
  };

  // Restaurer l'état précédent
  const handleRestore = () => {
    const previousState = undoStack.undo();
    if (!previousState) return;
    setPools(previousState.pools);
    setPoolCount(previousState.poolCount);
    setMinFencersPerPool(previousState.minFencersPerPool);
    setMaxFencersPerPool(previousState.maxFencersPerPool);
  };

  const canRestore = (): boolean => undoStack.canUndo;

  // Génère les poules avec la config passée explicitement (évite les closures périmées).
  // Tirage unique écran / moteur (#1979, lot 4) : shared/domain/pools/poolDraw
  const generatePools = (count: number, criteria: SeparationCriterion[]) => {
    if (fencers.length === 0 || count <= 0) return;
    const drawn = drawPools(fencers, {
      poolCount: count,
      poolMaxScore: maxScore,
      separation: criteria,
      // Poules de niveau par rang (docs/adr/0081)
      distribution,
      levelRankOf,
      customDistribution,
      customMatchOrder,
      boutOrder: boutOrderMode,
      // IDs uniques : persistés en DB (clé primaire globale, toutes compétitions confondues)
      newId: () => crypto.randomUUID(),
      now: () => new Date(),
      random: Math.random,
    });
    // Les arbitres suivent le numéro de poule quand il existe encore (ADR-0053)
    setPools(previous => keepRefereesByNumber(previous, drawn));
  };

  // Initialisation unique : depuis initialPools (session restaurée) ou calcul optimal
  // Le ref hasInitialized empêche la réinitialisation si initialPools arrive en retard (async DB)
  useEffect(() => {
    if (initialPools && initialPools.length > 0 && !hasInitialized.current) {
      hasInitialized.current = true;
      setPools(initialPools);
      setPoolCount(initialPools.length);
    } else if (fencers.length > 0 && pools.length === 0 && !hasInitialized.current) {
      hasInitialized.current = true;
      const optimalCount = calculateOptimalPoolCount(
        fencers.length,
        minFencersPerPool,
        maxFencersPerPool
      );
      setPoolCount(optimalCount);
      generatePools(optimalCount, separationCriteria);
    }
  }, [fencers.length, initialPools]);

  const handlePoolCountChange = (newCount: number) => {
    if (newCount >= 0 && newCount <= Math.ceil(fencers.length / 3)) {
      saveToHistory();
      setPoolCount(newCount);
      if (newCount === 0) {
        setPools([]);
      } else {
        generatePools(newCount, separationCriteria);
      }
    }
  };

  // Tour en vagues : poules de 2 à 10 (vagues classiques : 15) tireurs (docs/adr/0043) ; sinon 3 à 64
  const sizeBounds = wavesSizeBounds(boutOrderMode) ?? { min: 3, max: 64 };

  const handleMinFencersChange = (value: number) => {
    if (value >= sizeBounds.min && value <= maxFencersPerPool) {
      saveToHistory();
      setMinFencersPerPool(value);
      onSettingsChange?.(value, maxFencersPerPool);
    }
  };

  const handleMaxFencersChange = (value: number) => {
    if (value >= minFencersPerPool && value <= sizeBounds.max) {
      saveToHistory();
      setMaxFencersPerPool(value);
      onSettingsChange?.(minFencersPerPool, value);
    }
  };

  const regenerateMatches = (pool: Pool, keepPositions = false): Pool =>
    regeneratePoolMatches(
      { customMatchOrder, boutOrderMode },
      pool,
      getActiveCriteria(separationCriteria),
      maxScore,
      keepPositions
    );

  const handleDragStart = (fencer: Fencer, poolIndex: number) => {
    if (locked) return;
    setDraggedFencer({ fencer, poolIndex });
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  // Dépose un tireur dans une poule, à la position targetIndex (fin de poule par défaut).
  // Même poule → réordonnancement par glisser vers le haut / bas (#1037).
  const handleDrop = (e: React.DragEvent, targetPoolIndex: number, targetIndex?: number) => {
    e.preventDefault();
    e.stopPropagation();
    setDropTarget(null);

    if (locked || !draggedFencer) return;
    const movedFencer = draggedFencer.fencer;
    const fromPoolIndex = draggedFencer.poolIndex;
    setDraggedFencer(null);

    const source = pools[fromPoolIndex];
    const fromIndex = source.fencers.findIndex(f => f.id === movedFencer.id);
    if (fromIndex < 0) return;

    if (fromPoolIndex === targetPoolIndex) {
      let insertAt = targetIndex ?? source.fencers.length;
      if (insertAt > fromIndex) insertAt--;
      if (insertAt === fromIndex) return;
      saveToHistory();
      const newFencers = source.fencers.filter(f => f.id !== movedFencer.id);
      newFencers.splice(insertAt, 0, movedFencer);
      setPools(
        pools.map((p, i) =>
          i === targetPoolIndex ? regenerateMatches({ ...p, fencers: newFencers }, true) : p
        )
      );
      showUndoToast(t('pools.prep_moved'), handleRestore);
      return;
    }

    saveToHistory();
    const updatedPools = pools.map((pool, index) => {
      if (index === fromPoolIndex) {
        const newFencers = pool.fencers.filter(f => f.id !== movedFencer.id);
        return regenerateMatches({ ...pool, fencers: newFencers });
      }
      if (index === targetPoolIndex) {
        const newFencers = [...pool.fencers];
        newFencers.splice(targetIndex ?? newFencers.length, 0, movedFencer);
        return regenerateMatches({ ...pool, fencers: newFencers });
      }
      return pool;
    });

    setPools(updatedPools);
    showUndoToast(t('pools.prep_moved'), handleRestore);
  };

  // Échanges de tireurs entre poules pour atteindre le minimum de conflits
  const handleOptimize = () => {
    const optimized = optimizePoolConflicts(
      pools.map(p => p.fencers),
      getActiveCriteria(separationCriteria)
    );
    const changed = optimized.some((fs, i) => fs.some((f, j) => f.id !== pools[i].fencers[j]?.id));
    if (!changed) return;
    saveToHistory();
    setPools(
      pools.map((p, i) =>
        optimized[i].every((f, j) => f.id === p.fencers[j]?.id)
          ? p
          : regenerateMatches({ ...p, fencers: optimized[i] })
      )
    );
  };

  // Pistes des poules, poules dédoublées (docs/adr/0074 §1)
  const prepStrips = usePrepStrips({
    pools,
    setPools,
    frozen: !!frozen,
    stripsPerPool,
    stripStart,
    arenaCount,
    onStripChange,
  });
  const preparedStrips = prepStrips.prepared;

  const referees = usePrepReferees({
    competitionId,
    refereeingSettings,
    pools,
    setPools,
    saveToHistory,
    launched: () => prepStrips.launched(),
  });

  const getFencerCountStats = () => {
    if (pools.length === 0) return { min: 0, max: 0, avg: 0 };

    const counts = pools.map(p => p.fencers.length);
    return {
      min: Math.min(...counts),
      max: Math.max(...counts),
      avg: (counts.reduce((a, b) => a + b, 0) / counts.length).toFixed(1),
    };
  };

  const stats = getFencerCountStats();

  // Conflits actuels vs minimum théorique, par critère actif
  const fencerPools = pools.map(p => p.fencers);
  const conflictSummary = getActiveCriteria(separationCriteria).map(key => ({
    key,
    current: countConflicts(fencerPools, key),
    min: minConflicts(fencerPools, key),
  }));
  const canOptimize = conflictSummary.some(c => c.current > c.min);

  const suggestedPoolCount =
    fencers.length > 0
      ? calculateOptimalPoolCount(fencers.length, minFencersPerPool, maxFencersPerPool)
      : 0;

  /** Avertissement club/région affiché sur au moins une carte → cartes élargies (#1440) */
  const hasConflictWarning = pools.some(
    pool =>
      (isCriterionEnabled(separationCriteria, 'byClub') &&
        getPoolConflicts(pools, pool, f => f.club).size > 0) ||
      (isCriterionEnabled(separationCriteria, 'byRegion') &&
        getPoolConflicts(pools, pool, f => f.region).size > 0)
  );

  // Poules lancées : modifiées ou non en préparation (#1992)
  const launchedKey = useMemo(
    () => (onGoToPools && initialPools?.length ? poolsLayoutKey(initialPools) : null),
    [onGoToPools, initialPools]
  );
  const prepUnchanged = launchedKey !== null && poolsLayoutKey(pools) === launchedKey;

  const launchDisabled =
    !locked && poolCount > 0 && (pools.length === 0 || pools.some(p => p.fencers.length < 3));
  const launchDisabledReason =
    pools.length === 0 ? t('disabledReason.no_pool') : t('disabledReason.pool_min_fencers');
  const launchLabel =
    poolCount === 0
      ? t('pools.prep_skip_pools')
      : locked || prepUnchanged
        ? t('pools.prep_goto')
        : t(poolsLaunched ? 'pools.prep_relaunch' : 'pools.prep_launch');
  // Tireurs ajoutés depuis l'appel après la préparation : placés seulement à la repréparation (#1499)
  const placedIds = new Set(pools.flatMap(p => p.fencers.map(f => f.id)));
  const unplacedCount = poolCount > 0 ? fencers.filter(f => !placedIds.has(f.id)).length : 0;
  const handleLaunch = () => {
    if ((locked || prepUnchanged) && onGoToPools) return onGoToPools();
    if (locked) return;
    // Poules transmises (écrans distants / sync) : annulation refusée (#1301)
    undoStack.lock();
    return poolCount === 0
      ? onSkipPools?.()
      : onPoolsConfirm(
          // Poules dédoublées : leurs pistes partent au moteur (composition `strips`, ADR-0074)
          prepStrips.launched(),
          poolPreparationOf({
            poolCount,
            minPerPool: minFencersPerPool,
            maxPerPool: maxFencersPerPool,
            criteria: separationCriteria,
          })
        );
  };
  const handleLaunchRef = useRef(handleLaunch);
  useEffect(() => {
    handleLaunchRef.current = handleLaunch;
  });

  useEffect(() => {
    onLaunchActionChange?.({
      label: launchLabel,
      disabled: launchDisabled,
      disabledReason: launchDisabled ? launchDisabledReason : undefined,
      action: () => handleLaunchRef.current(),
    });
  }, [onLaunchActionChange, launchLabel, launchDisabled, launchDisabledReason]);

  useEffect(() => () => onLaunchActionChange?.(null), [onLaunchActionChange]);

  /** Nouvel ordre ou activation des critères : poules retirées */
  const applyCriteria = (next: SeparationCriterion[]) => {
    setSeparationCriteria(next);
    if (poolCount > 0) generatePools(poolCount, next);
  };

  return {
    locked,
    launchedSizes,
    stripRefereeEditable,
    settingsUnknown,
    competitionId,
    pools,
    poolCount,
    minFencersPerPool,
    maxFencersPerPool,
    sizeBounds,
    byRank,
    separationCriteria,
    applyCriteria,
    draggedFencer,
    setDraggedFencer,
    dropTarget,
    setDropTarget,
    handlePoolCountChange,
    handleMinFencersChange,
    handleMaxFencersChange,
    handleDragStart,
    handleDragOver,
    handleDrop,
    handleOptimize,
    prepStrips,
    preparedStrips,
    referees,
    stats,
    conflictSummary,
    canOptimize,
    suggestedPoolCount,
    hasConflictWarning,
    launchDisabled,
    launchDisabledReason,
    launchLabel,
    unplacedCount,
    handleLaunch,
    handleRestore,
    canRestore,
    timeSinceLastChange,
  };
}
