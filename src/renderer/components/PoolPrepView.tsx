/**
 * BPM - Escrime - Pool Preparation View Component
 * Allows configuring pools before starting matches
 * Licensed under GPL-3.0
 */

import React, { useState, useEffect, useRef, useMemo, useId } from 'react';
import { Fencer, Pool, Match, MatchStatus } from '../../shared/types';
import type { Referee, RefereeingSettings } from '../../shared/types';
import {
  calculateOptimalPoolCount,
  separationQuota,
  SeparationCriterionKey,
} from '../../shared/domain/pools/poolDistribution';
import {
  countConflicts,
  minConflicts,
  optimizePoolConflicts,
} from '../../shared/utils/poolOptimizer';
import PoolMatchOrderModal from './pool/PoolMatchOrderModal';
import { PrepRefereeModal } from './pool/PrepRefereeModal';
import { poolPreparationOf, poolsLayoutKey } from './poolLaunchState';
import type { PoolPreparation } from '../../shared/api/events';
import {
  planPoolBouts,
  type PoolBoutOrderMode,
  type PoolBoutPlan,
} from '../../shared/domain/pools/poolBoutOrder';
import { wavesSizeBounds } from '../../shared/domain/pools/waves';
import { useUndoStack } from '../hooks/useUndoStack';
import { useTranslation } from '../hooks/useTranslation';
import { useToast } from './Toast';
import { useBpmClient } from '../api/BpmClientContext';
import { loadCompetitionReferees } from '../api/refereeMapping';
import { poolComposition } from '../hooks/usePoolsLaunch';
import { neutralityConflicts } from '../../shared/domain/referees/refereeMatching';
import { useBusyElsewhere } from '../hooks/useBusyElsewhere';
import { useRefereeAbsences } from '../hooks/useRefereeAbsences';
import { presenceText } from './DayUnavailabilityPanel';
import { formatAssignment } from './eventDayFormat';
import { resolveRefereeing } from '../../shared/domain/referees/refereeingSettings';
import { stripNumbers } from '../../shared/utils/stripRange';
import { Button } from './common/Button';
import { ReasonButton } from './common/ReasonButton';
import { Gavel, SkipForward, TriangleAlert, UserRound } from 'lucide-react';
import { Icon } from './common/Icon';
import { drawPools, type PoolDistributionMode } from '../../shared/domain/pools/poolDraw';

const HINT_DISMISSED_KEY = 'bp_poolprep_hint_dismissed';
const NAMES_SWAPPED_KEY = 'bp_poolprep_names_swapped';

/** Libellé d'un tireur : « Prénom N. » ou, inversé, « Nom Prénom » (présentation seule) */
function formatFencerName(fencer: Fencer, swapped: boolean): string {
  return swapped
    ? `${fencer.lastName} ${fencer.firstName}`
    : `${fencer.firstName} ${fencer.lastName.charAt(0)}.`;
}

const CRITERION_NOUN: Record<SeparationCriterionKey, string> = {
  byClub: 'pools.prep_crit_club',
  byRegion: 'pools.prep_crit_region',
  byNation: 'pools.prep_crit_nation',
};

const CRITERION_LABEL: Record<SeparationCriterionKey, string> = {
  byClub: 'pools.prep_sep_club',
  byRegion: 'pools.prep_sep_region',
  byNation: 'pools.prep_sep_nation',
};

/** Arbitres gardés par numéro de poule quand les poules sont retirées (docs/adr/0053) */
function keepRefereesByNumber(previous: Pool[], next: Pool[]): Pool[] {
  const byNumber = new Map(
    previous.filter(p => p.referees?.length).map(p => [p.number, p.referees])
  );
  return next.map(p => {
    const referees = byNumber.get(p.number);
    return referees ? { ...p, referees } : p;
  });
}

interface PoolPrepViewProps {
  fencers: Fencer[];
  /** Épreuve : arbitres de la salle et proposition du moteur (absente hors moteur : pas d'arbitre) */
  competitionId?: string;
  /**
   * Arbitres prévus à la préparation (défaut : oui). Non quand le moteur tire lui-même
   * (ordre d'entrée provisoire, ADR-0048) : la composition n'est pas envoyée (ADR-0053)
   */
  refereePlanning?: boolean;
  /** Arbitres au plus par poule (1 par défaut ; plus en mode expert) */
  maxRefereesPerPool?: number;
  /** Réglages d'arbitrage de l'épreuve : neutralité des arbitres choisis (ADR-0014) */
  refereeingSettings?: RefereeingSettings;
  initialPools?: Pool[];
  maxScore: number;
  minFencersPerPool?: number;
  maxFencersPerPool?: number;
  expertMode?: boolean;
  /** Nombre de pistes de la saisie distante (choix de piste en mode expert) */
  arenaCount?: number;
  /** Première piste de l'intervalle (1 par défaut) */
  stripStart?: number;
  /** Piste modifiée : appliquée immédiatement si la poule est déjà lancée (#1037) */
  onStripChange?: (poolId: string, strip: number | undefined) => void;
  /** Poules déjà lancées une fois : le bouton devient « Relancer les poules » (#1499) */
  poolsLaunched?: boolean;
  /**
   * Poules lancées : préparation figée en lecture seule (docs/adr/0066). Piste et arbitres
   * modifiables tant que `editable` (aucun tableau) ; « Repréparer » pour le reste.
   */
  frozen?: PoolPrepFrozen;
  /** Repréparation en cours : retour à la vue figée, poules lancées inchangées (ADR-0066) */
  onCancelReprepare?: () => void;
  /** Lancement : poules et réglages de la préparation, enregistrés avec elles (ADR-0066) */
  onPoolsConfirm: (pools: Pool[], preparation: PoolPreparation) => void;
  /**
   * Poules lancées : sans modification, le bouton devient « Aller aux poules » (sans alerte) ;
   * « Repréparer » remplace « Annuler les modifications » de #1992 (ADR-0066)
   */
  onGoToPools?: () => void;
  onSkipPools?: () => void;
  onSettingsChange?: (min: number, max: number) => void;
  /** Expose le bouton « Lancer les poules » à la barre de navigation (#945) */
  onLaunchActionChange?: (action: PoolPrepLaunchAction | null) => void;
  /**
   * Répartition spécifique (tournoi des rapières : regroupement par niveau).
   * Remplace la répartition serpentin et désactive les critères de séparation.
   */
  customDistribution?: (fencers: Fencer[], poolCount: number) => Fencer[][];
  /** Rang de niveau (0 = plus faible) : ajoute le critère « Niveau » qui regroupe les mêmes niveaux (#1441) */
  levelRankOf?: (fencer: Fencer) => number;
  /** Répartition du tour (formule, ADR-0043) : « par niveau » active le critère « Niveau » */
  distribution?: PoolDistributionMode;
  /** Critères proposés (défaut : club, région, nation [+ niveau]) — rapières : club + niveau */
  separationKeys?: Array<SeparationCriterionKey | 'byLevel' | 'byRanking'>;
  /** Affichage d'une ligne (rapières : nom d'équipe + bulle niveau) */
  fencerDisplay?: (fencer: Fencer) => { label: string; pill?: string; pillTitle?: string };
  /** Numéro affiché devant le tireur (défaut : position dans la poule) — rapières : n° d'appel (#1816) */
  positionOf?: (fencer: Fencer) => number | string | undefined;
  /** Ordre des matchs spécifique (paires 1-indexées), ex. vagues des rapières */
  customMatchOrder?: (poolFencers: Fencer[]) => [number, number][];
  /** Ordre des matchs : FIE o.69/o.70 (défaut) ou libre, rondes de Berger (#1964) */
  boutOrderMode?: PoolBoutOrderMode;
  /** Brouillon conservé hors de la vue : modifications gardées au retour vers l'appel (#1649) */
  draft?: PoolPrepDraft | null;
  onDraftChange?: (draft: PoolPrepDraft) => void;
}

/** État de préparation en cours (poules, nombre, critères de séparation) */
export interface PoolPrepDraft {
  pools: Pool[];
  poolCount: number;
  criteria: Array<{ key: SeparationCriterionKey | 'byLevel' | 'byRanking'; enabled: boolean }>;
}

/** Vue figée des poules lancées (docs/adr/0066) */
export interface PoolPrepFrozen {
  /** Réglages enregistrés au lancement ; absents : inconnus (lancement antérieur) */
  preparation?: PoolPreparation;
  /** Piste et arbitres modifiables (aucun tableau généré) */
  editable: boolean;
  onReprepare?: () => void;
  /** Arbitres d'une poule lancée, écrits par le moteur comme dans l'onglet Poules */
  onRefereesChange?: (poolId: string, referees: Referee[]) => void;
}

export interface PoolPrepLaunchAction {
  label: string;
  disabled: boolean;
  /** Pourquoi le lancement est impossible (#2638) */
  disabledReason?: string;
  action: () => void;
}

interface PoolStateSnapshot {
  pools: Pool[];
  poolCount: number;
  minFencersPerPool: number;
  maxFencersPerPool: number;
}

const PoolPrepView: React.FC<PoolPrepViewProps> = ({
  fencers,
  competitionId: launchCompetitionId,
  refereePlanning = true,
  maxRefereesPerPool = 1,
  refereeingSettings,
  initialPools,
  maxScore,
  minFencersPerPool: initialMin = 5,
  maxFencersPerPool: initialMax = 7,
  expertMode = false,
  arenaCount = 1,
  stripStart = 1,
  onStripChange,
  poolsLaunched = false,
  frozen,
  onCancelReprepare,
  onPoolsConfirm,
  onGoToPools,
  onSkipPools,
  onSettingsChange,
  onLaunchActionChange,
  customDistribution,
  levelRankOf,
  distribution,
  separationKeys,
  fencerDisplay,
  customMatchOrder,
  boutOrderMode = 'fie',
  positionOf,
  draft,
  onDraftChange,
}) => {
  const { t } = useTranslation();
  const uid = useId();
  // Préparation figée (docs/adr/0066) : répartition en lecture seule
  const locked = !!frozen;
  /** Tailles des poules lancées : bornes affichées quand les réglages sont inconnus */
  const launchedSizes = (initialPools ?? []).map(p => p.fencers.length);
  const stripRefereeEditable = !frozen || frozen.editable;
  const settingsUnknown = !!frozen && !frozen.preparation;
  const { showUndoToast, showToast } = useToast();
  const client = useBpmClient();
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

  // Arbitres de l'épreuve (contrat listReferees) : choix à la main et proposition (ADR-0053)
  const competitionId = refereePlanning ? launchCompetitionId : undefined;
  const [competitionReferees, setCompetitionReferees] = useState<Referee[]>([]);
  const [proposing, setProposing] = useState(false);
  useEffect(() => {
    if (!competitionId) return;
    let cancelled = false;
    loadCompetitionReferees(client, competitionId)
      .then(refs => {
        if (!cancelled) setCompetitionReferees(refs);
      })
      .catch(() => {
        if (!cancelled) setCompetitionReferees([]);
      });
    return () => {
      cancelled = true;
    };
  }, [client, competitionId]);
  const neutrality = useMemo(
    () => resolveRefereeing(refereeingSettings).neutrality,
    [refereeingSettings]
  );

  interface SeparationCriterion {
    key: SeparationCriterionKey | 'byLevel' | 'byRanking';
    label: string;
    enabled: boolean;
  }
  const [separationCriteria, setSeparationCriteria] = useState<SeparationCriterion[]>(() => {
    const defaults: SeparationCriterion[] = [
      // Classement : rang 1 par défaut (serpentin puis échanges entre rangs voisins, o.68.2),
      // toujours actif, déplaçable ; l'ordre des critères fixe leur priorité
      { key: 'byRanking' as const, label: 'Classement', enabled: true },
      { key: 'byClub' as const, label: 'Club', enabled: !customDistribution },
      { key: 'byRegion' as const, label: 'Région', enabled: !customDistribution },
      { key: 'byNation' as const, label: 'Nation', enabled: false },
      ...(levelRankOf
        ? [{ key: 'byLevel' as const, label: 'Niveau', enabled: distribution === 'byLevel' }]
        : []),
    ].filter(c => !separationKeys || separationKeys.includes(c.key));
    if (!initialDraft) return defaults;
    // Ordre et activation repris du brouillon (#1649)
    const restored = initialDraft.criteria.flatMap(d => {
      const c = defaults.find(x => x.key === d.key);
      return c ? [{ ...c, enabled: c.key === 'byRanking' || d.enabled }] : [];
    });
    return [...restored, ...defaults.filter(c => !restored.some(r => r.key === c.key))];
  });
  const [dragCriterionIdx, setDragCriterionIdx] = useState<number | null>(null);

  const isSeparationKey = (k: SeparationCriterion['key']): k is SeparationCriterionKey =>
    k in CRITERION_NOUN;

  const getActiveCriteria = (criteria: SeparationCriterion[]): SeparationCriterionKey[] =>
    criteria.filter(c => c.enabled).flatMap(c => (isSeparationKey(c.key) ? [c.key] : []));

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

  const [showMatchOrderModal, setShowMatchOrderModal] = useState(false);
  // Inversion nom / prénom : présentation uniquement, sans effet sur la répartition
  const [namesSwapped, setNamesSwapped] = useState<boolean>(() => {
    try {
      return localStorage.getItem(NAMES_SWAPPED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggleNamesSwapped = () => {
    setNamesSwapped(prev => {
      const next = !prev;
      try {
        localStorage.setItem(NAMES_SWAPPED_KEY, next ? '1' : '0');
      } catch {
        // stockage indisponible : inversion conservée pour la session seulement
      }
      return next;
    });
  };
  const [hintDismissed, setHintDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(HINT_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const dismissHint = () => {
    setHintDismissed(true);
    try {
      localStorage.setItem(HINT_DISMISSED_KEY, '1');
    } catch {
      // stockage indisponible : masqué pour la session seulement
    }
  };
  const RESTORE_WINDOW_MINUTES = 5;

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

  const formatElapsedTime = (seconds: number): string => {
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${minutes}m ${secs}s`;
  };

  /**
   * Numéros et ordre des matchs (#1964) : coéquipiers sur les numéros réservés (o.70),
   * sauf échange manuel (keepPositions) où seule la table est choisie.
   */
  const planFor = (
    poolFencers: Fencer[],
    criteria: SeparationCriterionKey[],
    keepPositions = false
  ): Pick<PoolBoutPlan, 'positions' | 'bouts'> =>
    customMatchOrder
      ? { positions: poolFencers, bouts: customMatchOrder(poolFencers) }
      : planPoolBouts(poolFencers, criteria, { mode: boutOrderMode, keepPositions });

  // Génère les poules avec la config passée explicitement (évite les closures périmées).
  // Tirage unique écran / moteur (#1979, lot 4) : shared/domain/pools/poolDraw
  const generatePools = (count: number, criteria: SeparationCriterion[]) => {
    if (fencers.length === 0 || count <= 0) return;
    const drawn = drawPools(fencers, {
      poolCount: count,
      poolMaxScore: maxScore,
      separation: criteria,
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

  const regenerateMatches = (pool: Pool, keepPositions = false): Pool => {
    const { positions, bouts: matchOrder } = planFor(
      pool.fencers,
      getActiveCriteria(separationCriteria),
      keepPositions
    );
    pool = { ...pool, fencers: positions };
    const now = new Date();

    const newMatches: Match[] = matchOrder.map(([a, b], matchIndex) => ({
      id: crypto.randomUUID(),
      number: matchIndex + 1,
      fencerA: pool.fencers[a - 1],
      fencerB: pool.fencers[b - 1],
      scoreA: null,
      scoreB: null,
      maxScore,
      status: MatchStatus.NOT_STARTED,
      poolId: pool.id,
      createdAt: now,
      updatedAt: now,
    }));

    return {
      ...pool,
      matches: newMatches,
      isComplete: false,
      ranking: [],
      updatedAt: now,
    };
  };

  /** Table retenue et coéquipiers placés (o.70), ex. « Ordre trio (poule de 7) » (#1964) */
  const boutBadge = (pool: Pool) => {
    if (customMatchOrder) return null;
    const plan = planPoolBouts(pool.fencers, getActiveCriteria(separationCriteria), {
      mode: boutOrderMode,
      keepPositions: true,
    });
    if (plan.table === 'waves' || (plan.table === 'standard' && plan.groups.length === 0))
      return null;
    const detail = plan.groups
      .map(g => t('matchOrder.group', { value: g.value, positions: g.positions.join(', ') }))
      .join(' · ');
    // Ligne à part, sous « Poule N » : ne recouvre plus le titre (#2300, point 6)
    return (
      <div className="pool-prep-card-subtitle">
        <span
          className="pool-prep-badge-unique pool-prep-badge-order"
          title={detail || undefined}
          data-testid="pool-bout-table"
        >
          {t(`matchOrder.table_${plan.table}`)}
        </span>
      </div>
    );
  };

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

  const setPoolReferees = (poolIndex: number, referees: Referee[]) => {
    saveToHistory();
    setPools(pools.map((p, i) => (i === poolIndex ? { ...p, referees } : p)));
  };

  // Arbitres occupés sur une autre épreuve de la journée (#1714) : avertissement, comme le moteur
  // au lancement (refereeConflicts busy_elsewhere, amendement de l'ADR-0053)
  const busyElsewhere = useBusyElsewhere(competitionId);
  // Arrivée, départ, pauses des arbitres (docs/adr/0068) : signalés, comme le moteur au lancement
  const absences = useRefereeAbsences(competitionId);

  /** Critères de neutralité qu'un arbitre ne respecte pas sur la poule (même règle que le moteur) */
  const refereeConflictReasons = (pool: Pool, referee: Referee) => {
    const current = competitionReferees.find(r => r.id === referee.id) ?? referee;
    return neutralityConflicts(
      current,
      {
        id: pool.id,
        clubs: pool.fencers.map(f => f.club),
        nationalities: pool.fencers.map(f => f.nationality),
        regions: pool.fencers.map(f => f.region),
      },
      neutrality
    );
  };

  /** Avertissements d'un arbitre sur la poule : neutralité et occupé ailleurs (jamais bloquant) */
  const refereeWarning = (pool: Pool, referee: Referee): string | undefined => {
    const parts: string[] = [];
    const reasons = refereeConflictReasons(pool, referee)
      .map(r => t(`refereeManager.reason_${r}`))
      .join(', ');
    if (reasons) parts.push(t('pools.prep_referee_conflict', { reasons }));
    if (busyElsewhere[referee.id]) {
      parts.push(
        t('eventDay.busy_elsewhere', {
          where: busyElsewhere[referee.id].map(a => formatAssignment(a, t)).join(', '),
        })
      );
    }
    const presence = absences[referee.id] ? presenceText(absences[referee.id], t) : null;
    if (presence) parts.push(presence);
    return parts.length ? parts.join(' · ') : undefined;
  };

  // Modale de choix des arbitres : celle de la poule lancée (PoolRefereeModal, #2487)
  const [refereeModalIndex, setRefereeModalIndex] = useState<number | null>(null);
  const refereeModalPool = refereeModalIndex != null ? pools[refereeModalIndex] : undefined;

  // Proposition du moteur sur les poules du brouillon (aperçu, rien n'est écrit : ADR-0053)
  const handleProposeReferees = async () => {
    if (!competitionId || pools.length === 0) return;
    setProposing(true);
    try {
      const out = await client.call('assignReferees', {
        competitionId,
        composition: poolComposition(pools),
        dryRun: true,
      });
      const byNumber = new Map(out.assignments.map(a => [a.poolNumber, a.refereeId]));
      let applied = 0;
      const next = pools.map(p => {
        const referee = competitionReferees.find(r => r.id === byNumber.get(p.number));
        if (!referee || p.referees?.length) return p;
        applied++;
        return { ...p, referees: [referee] };
      });
      if (applied > 0) {
        saveToHistory();
        setPools(next);
        showToast(t('pools.prep_referee_proposed', { count: applied }), 'success');
      }
      out.warnings.forEach(w => showToast(w, 'warning'));
    } catch (e) {
      showToast(
        t('pools.prep_referee_propose_failed', {
          message: (e as Error).message ?? (e as { code?: string }).code ?? '',
        }),
        'error'
      );
    } finally {
      setProposing(false);
    }
  };

  const handleStripChange = (poolIndex: number, strip: number | undefined) => {
    const pool = pools[poolIndex];
    // Vue figée : la piste vient de l'état relu après la commande, pas d'affichage anticipé
    if (!frozen) setPools(pools.map((p, i) => (i === poolIndex ? { ...p, strip } : p)));
    if (pool) onStripChange?.(pool.id, strip);
  };

  // Pistes attribuées à plusieurs poules → signalées en rouge
  const duplicateStrips = new Set<number>();
  {
    const seen = new Set<number>();
    pools.forEach(p => {
      if (p.strip == null) return;
      if (seen.has(p.strip)) duplicateStrips.add(p.strip);
      seen.add(p.strip);
    });
  }
  const stripOptions = stripNumbers(
    stripStart,
    Math.max(arenaCount, ...pools.map(p => p.strip ?? 0))
  );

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

  const POOL_ACCENTS = ['#3B5BDB', '#0D9488', '#7C3AED', '#D97706', '#DB2777', '#16A34A'];
  const POOL_ACCENT_BGS = [
    'rgba(59,91,219,0.10)',
    'rgba(13,148,136,0.10)',
    'rgba(124,58,237,0.10)',
    'rgba(217,119,6,0.10)',
    'rgba(219,39,119,0.10)',
    'rgba(22,163,74,0.10)',
  ];

  const countBy = (list: Fencer[], pick: (f: Fencer) => string | undefined) => {
    const counts = new Map<string, number>();
    list.forEach(f => {
      const v = pick(f)?.trim();
      if (v) counts.set(v, (counts.get(v) || 0) + 1);
    });
    return counts;
  };
  const allPoolFencers = pools.flatMap(p => p.fencers);

  /**
   * Valeurs au-delà du quota dans une poule (club, région…) → nombre d'occurrences.
   * Quota BPM - Escrime : ⌈effectif de la valeur / nb poules⌉ (un gros club se répartit sans alerte).
   */
  const getPoolConflicts = (
    pool: Pool,
    pick: (f: Fencer) => string | undefined
  ): Map<string, number> => {
    const counts = countBy(pool.fencers, pick);
    const totals = countBy(allPoolFencers, pick);
    counts.forEach((n, v) => {
      if (n <= separationQuota(totals.get(v) ?? n, pools.length)) counts.delete(v);
    });
    return counts;
  };

  const isCriterionEnabled = (key: SeparationCriterionKey) =>
    separationCriteria.some(c => c.key === key && c.enabled);

  /** Critère de séparation de priorité 1 (premier actif) : valeur affichée dans la pastille (#1440) */
  const primaryKey = separationCriteria.find(
    (c): c is SeparationCriterion & { key: SeparationCriterionKey } =>
      c.enabled && c.key in CRITERION_NOUN
  )?.key;
  const primaryValue = (f: Fencer): string | undefined => {
    if (primaryKey === 'byRegion') return f.region;
    if (primaryKey === 'byNation') return f.nationality;
    return f.club;
  };

  /** « Club Street Fighter » → « Street Fighter » (gain de place, nom complet en infobulle) */
  const shortClub = (club: string) => club.replace(/^club\s+/i, '');

  const formatConflicts = (conflicts: Map<string, number>) =>
    [...conflicts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([v, n]) => `${n}× ${v}`)
      .join(', ');

  /** Avertissement club/région affiché sur au moins une carte → cartes élargies (#1440) */
  const hasConflictWarning = pools.some(
    pool =>
      (isCriterionEnabled('byClub') && getPoolConflicts(pool, f => f.club).size > 0) ||
      (isCriterionEnabled('byRegion') && getPoolConflicts(pool, f => f.region).size > 0)
  );

  /** Classement moyen des tireurs classés de la poule (force de la poule) */
  const getPoolAvgRanking = (pool: Pool): number | null => {
    const ranks = pool.fencers.map(f => f.ranking).filter((r): r is number => r != null && r > 0);
    return ranks.length ? Math.round(ranks.reduce((a, b) => a + b, 0) / ranks.length) : null;
  };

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
          pools,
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

  return (
    <>
      <div className="is-b80bf3">
        {/* Configuration Panel */}
        <div className="pool-prep-config is-73233b">
          {frozen && (
            <div className="pool-prep-frozen" role="status" data-testid="pool-prep-frozen">
              <div className="pool-prep-frozen-text">
                <strong>{t('pools.prep_frozen')}</strong>
                <span>
                  {t('pools.prep_frozen_summary', {
                    count: pools.length,
                    min:
                      frozen.preparation?.minPerPool ??
                      (launchedSizes.length ? Math.min(...launchedSizes) : minFencersPerPool),
                    max:
                      frozen.preparation?.maxPerPool ??
                      (launchedSizes.length ? Math.max(...launchedSizes) : maxFencersPerPool),
                  })}
                </span>
                <span className="u-hint">
                  {t(frozen.editable ? 'pools.prep_frozen_hint' : 'pools.prep_frozen_closed')}
                </span>
                {settingsUnknown && (
                  <span className="u-hint">{t('pools.prep_settings_unknown')}</span>
                )}
              </div>
              {frozen.onReprepare && frozen.editable && (
                <Button
                  onClick={frozen.onReprepare}
                  title={t('pools.prep_reprepare_title')}
                  data-testid="pool-prep-reprepare"
                >
                  {t('pools.prep_reprepare')}
                </Button>
              )}
            </div>
          )}
          {/* Pool count stepper */}
          {!locked && (
            <div>
              <label className="is-4a41e7">{t('pools.prep_pool_count')}</label>
              <div className="u-row">
                <div className="pool-prep-stepper">
                  <ReasonButton
                    aria-label={t('actions.decrease')}
                    className="pool-prep-stepper-btn"
                    onClick={() => handlePoolCountChange(poolCount - 1)}
                    disabledReason={poolCount <= 0 && t('disabledReason.min_reached')}
                  >
                    −
                  </ReasonButton>
                  <span className="pool-prep-stepper-value">{poolCount}</span>
                  <ReasonButton
                    aria-label={t('actions.increase')}
                    className="pool-prep-stepper-btn"
                    onClick={() => handlePoolCountChange(poolCount + 1)}
                    disabledReason={
                      poolCount >= Math.ceil(fencers.length / 3) && t('disabledReason.max_reached')
                    }
                  >
                    +
                  </ReasonButton>
                </div>
                {poolCount !== 1 && (
                  <Button
                    className="is-8ee77f"
                    onClick={() => handlePoolCountChange(1)}
                    title={t('pools.prep_single_title')}
                  >
                    {t('pools.prep_single')}
                  </Button>
                )}
                {poolCount > 0 && suggestedPoolCount > 0 && suggestedPoolCount !== poolCount && (
                  <Button
                    className="is-8ee77f"
                    onClick={() => handlePoolCountChange(suggestedPoolCount)}
                    title={t('pools.prep_suggested_title', {
                      min: minFencersPerPool,
                      max: maxFencersPerPool,
                    })}
                  >
                    {t('pools.prep_suggested', { n: suggestedPoolCount })}
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Min / Max fencers */}
          {!locked && (
            <div className="pool-prep-minmax">
              <div>
                <label className="is-4a41e7" htmlFor={`${uid}-min`}>
                  {t('pools.prep_min')}
                </label>
                <input
                  id={`${uid}-min`}
                  type="number"
                  value={minFencersPerPool}
                  onChange={e => handleMinFencersChange(parseInt(e.target.value) || 5)}
                  min={sizeBounds.min}
                  max={maxFencersPerPool}
                  className="is-e30a97"
                />
              </div>
              <span className="pool-prep-minmax-sep" aria-hidden="true" />
              <div>
                <label className="is-4a41e7" htmlFor={`${uid}-max`}>
                  {t('pools.prep_max')}
                </label>
                <input
                  id={`${uid}-max`}
                  type="number"
                  value={maxFencersPerPool}
                  onChange={e => handleMaxFencersChange(parseInt(e.target.value) || 7)}
                  min={minFencersPerPool}
                  max={sizeBounds.max}
                  className="is-e30a97"
                />
              </div>
            </div>
          )}

          {/* Separation pill toggles with drag-and-drop priority */}
          {!customDistribution && !settingsUnknown && (
            <div>
              <label className="is-4a41e7">
                {t('pools.prep_separation')}{' '}
                {!locked && <span className="is-a1a583">{t('pools.prep_drag_priority')}</span>}
              </label>
              <div className="is-d105ea">
                {separationCriteria.map((criterion, idx) => (
                  <button
                    key={criterion.key}
                    draggable={!locked}
                    disabled={locked}
                    onDragStart={() => setDragCriterionIdx(idx)}
                    onDragOver={e => {
                      e.preventDefault();
                    }}
                    onDrop={e => {
                      e.preventDefault();
                      if (dragCriterionIdx === null || dragCriterionIdx === idx) return;
                      const next = [...separationCriteria];
                      const [moved] = next.splice(dragCriterionIdx, 1);
                      next.splice(idx, 0, moved);
                      setSeparationCriteria(next);
                      setDragCriterionIdx(null);
                      if (poolCount > 0) generatePools(poolCount, next);
                    }}
                    onDragEnd={() => setDragCriterionIdx(null)}
                    onClick={() => {
                      if (criterion.key === 'byRanking') return;
                      const next = separationCriteria.map((c, i) =>
                        i === idx ? { ...c, enabled: !c.enabled } : c
                      );
                      setSeparationCriteria(next);
                      if (poolCount > 0) generatePools(poolCount, next);
                    }}
                    className={`pool-prep-pill-toggle${criterion.enabled ? ' active' : ''} is-4b8e01`}
                    aria-pressed={criterion.enabled}
                    title={t(
                      criterion.key === 'byRanking'
                        ? 'pools.prep_sep_title_ranking'
                        : criterion.enabled
                          ? 'pools.prep_sep_title_on'
                          : 'pools.prep_sep_title_off',
                      { n: String(idx + 1) }
                    )}
                  >
                    <span className="pool-prep-pill-grip" aria-hidden="true">
                      ⠿
                    </span>
                    <span className="is-d68a6d">{idx + 1}.</span>
                    {t(
                      criterion.key === 'byLevel'
                        ? 'teamEntry.level'
                        : criterion.key === 'byRanking'
                          ? 'pools.prep_sep_ranking'
                          : CRITERION_LABEL[criterion.key]
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          <Button
            className="is-e39735"
            onClick={() => setShowMatchOrderModal(true)}
            title={t('pools.prep_match_order_title')}
          >
            {t('pools.prep_match_order')}
          </Button>

          {!refereePlanning && launchCompetitionId && poolCount > 0 && (
            <p className="pool-prep-referee-hint">{t('pools.prep_referee_after_launch')}</p>
          )}
          {competitionId && poolCount > 0 && !locked && (
            <Button
              className="is-e39735"
              onClick={handleProposeReferees}
              disabled={proposing}
              disabledReason={pools.length === 0 && t('disabledReason.no_pool')}
              title={t('pools.prep_referee_propose_title')}
            >
              {t('pools.prep_referee_propose')}
            </Button>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={toggleNamesSwapped}
            aria-label={t('pools.prep_swap_names')}
            aria-pressed={namesSwapped}
            title={t('pools.prep_swap_names_title')}
            icon={<Icon icon={UserRound} />}
            className={`pool-prep-swap-names${namesSwapped ? ' active' : ''}`}
          />

          {conflictSummary.length > 0 && pools.length > 1 && !settingsUnknown && (
            <div className="pool-prep-conflict-summary">
              {conflictSummary.map(c => (
                <span
                  key={c.key}
                  className={c.current > c.min ? 'over' : undefined}
                  title={t('pools.prep_conflicts_title', {
                    crit: t(CRITERION_NOUN[c.key]),
                    n: c.current,
                    min: c.min,
                  })}
                >
                  {t(CRITERION_NOUN[c.key])} {c.current}
                  <span className="is-bfc11c"> / min {c.min}</span>
                </span>
              ))}
              {!locked && (
                <Button
                  className="is-8ee77f"
                  onClick={handleOptimize}
                  disabledReason={!canOptimize && t('pools.prep_optimize_min')}
                  title={t('pools.prep_optimize_title')}
                >
                  {t('pools.prep_optimize')}
                </Button>
              )}
            </div>
          )}

          <div className="pool-prep-stats-badge is-538764">
            <span className="is-e65801">
              {t('pools.prep_pools', { count: pools.length })} ·{' '}
              {t('pools.prep_fencers', { count: fencers.length })}
            </span>
            <span className="is-7718ed">
              {t('pools.prep_stats', { min: stats.min, max: stats.max, avg: stats.avg })}
            </span>
          </div>
          {unplacedCount > 0 && (
            <div className="pool-prep-unplaced" role="status">
              {t('pools.prep_unplaced', { count: unplacedCount })}
            </div>
          )}
        </div>

        {/* Pools Grid */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            display: poolCount === 0 ? 'flex' : 'grid',
            gridTemplateColumns:
              poolCount === 0
                ? undefined
                : `repeat(auto-fill, minmax(${hasConflictWarning ? 360 : 280}px, 1fr))`,
            alignItems: poolCount === 0 ? 'center' : undefined,
            justifyContent: poolCount === 0 ? 'center' : undefined,
            gap: '1rem',
            padding: '0.5rem',
          }}
        >
          {poolCount === 0 ? (
            <div className="is-4019f6">
              <div className="is-a4f6e6">
                <Icon icon={SkipForward} />
              </div>
              <div className="is-fa1333">{t('pools.prep_no_pool')}</div>
              <div className="is-27895a">{t('pools.prep_no_pool_hint')}</div>
            </div>
          ) : null}

          {pools.map((pool, poolIndex) => {
            const accent = POOL_ACCENTS[poolIndex % POOL_ACCENTS.length];
            const accentBg = POOL_ACCENT_BGS[poolIndex % POOL_ACCENT_BGS.length];
            const clubConflicts = isCriterionEnabled('byClub')
              ? getPoolConflicts(pool, f => f.club)
              : new Map<string, number>();
            const regionConflicts = isCriterionEnabled('byRegion')
              ? getPoolConflicts(pool, f => f.region)
              : new Map<string, number>();
            const primaryConflicts = primaryKey
              ? getPoolConflicts(pool, f => primaryValue(f))
              : new Map<string, number>();
            const topClubConflict = [...clubConflicts.entries()].sort((a, b) => b[1] - a[1])[0];
            const avgRanking = getPoolAvgRanking(pool);
            const isOutOfRange =
              pools.length > 1 &&
              (pool.fencers.length < minFencersPerPool || pool.fencers.length > maxFencersPerPool);

            return (
              <div
                key={pool.id}
                onDragOver={handleDragOver}
                onDrop={e => handleDrop(e, poolIndex)}
                className={`pool-prep-card${draggedFencer?.poolIndex === poolIndex ? ' pool-prep-card-active' : ''}`}
                style={
                  { '--pool-accent': accent, '--pool-accent-bg': accentBg } as React.CSSProperties
                }
              >
                <div className="pool-prep-card-header u-row-between">
                  <div className="is-5c17a8 pool-prep-card-title">
                    <h3
                      style={{
                        fontSize: '0.95rem',
                        fontWeight: 700,
                        margin: 0,
                        color: accent,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {t('pools.prep_pool_n', { n: pool.number })}
                    </h3>
                    {pools.length === 1 && (
                      <span className="pool-prep-badge-unique">{t('pools.prep_unique')}</span>
                    )}
                    {topClubConflict && (
                      <span
                        className="pool-prep-conflict-warning"
                        title={t('pools.prep_same_club', { list: formatConflicts(clubConflicts) })}
                      >
                        <Icon icon={TriangleAlert} /> {topClubConflict[1]}×{' '}
                        {shortClub(topClubConflict[0])}
                        {clubConflicts.size > 1 && ` +${clubConflicts.size - 1}`}
                      </span>
                    )}
                    {regionConflicts.size > 0 && (
                      <span
                        className="pool-prep-conflict-warning"
                        title={t('pools.prep_same_region', {
                          list: formatConflicts(regionConflicts),
                        })}
                      >
                        {t('pools.prep_region_warn')}
                      </span>
                    )}
                    {boutBadge(pool)}
                  </div>
                  <div className="u-row pool-prep-card-meta">
                    {avgRanking != null && (
                      <span
                        className="pool-prep-strength"
                        title={t('pools.prep_avg_ranking_title')}
                      >
                        {t('pools.prep_avg', { n: avgRanking })}
                      </span>
                    )}
                    {expertMode && (
                      <label className="is-2c9d44">
                        {t('pools.prep_strip')}
                        <select
                          value={pool.strip ?? ''}
                          disabled={!stripRefereeEditable}
                          onChange={e => {
                            const val = e.target.value;
                            handleStripChange(
                              poolIndex,
                              val === '' ? undefined : parseInt(val, 10)
                            );
                          }}
                          title={
                            pool.strip != null && duplicateStrips.has(pool.strip)
                              ? t('pools.prep_strip_duplicate')
                              : t('pools.prep_strip_title')
                          }
                          className={`pool-prep-strip-select${pool.strip != null && duplicateStrips.has(pool.strip) ? ' duplicate' : ''}`}
                        >
                          <option value="">–</option>
                          {stripOptions.map(n => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <span className={`pool-prep-count-badge${isOutOfRange ? ' danger' : ''}`}>
                      {pool.fencers.length}
                    </span>
                  </div>
                </div>

                {(competitionId || (pool.referees?.length ?? 0) > 0) && (
                  <div className="pool-prep-referees">
                    {/* Même pastille et même modale que la poule lancée (PoolView, #2487) */}
                    <button
                      type="button"
                      onClick={() => setRefereeModalIndex(poolIndex)}
                      disabled={!competitionId || !stripRefereeEditable}
                      title={
                        (pool.referees?.length ?? 0) > 0
                          ? t('poolView.referees_title', {
                              count: pool.referees!.length,
                              list: pool
                                .referees!.map(r => `${r.lastName} ${r.firstName}`)
                                .join(', '),
                            })
                          : maxRefereesPerPool > 1
                            ? t('poolView.assign_referees')
                            : t('poolView.assign_referee')
                      }
                      className={`pv-pill${pool.referees?.length ? ' is-assigned' : ''}`}
                    >
                      <Icon icon={Gavel} />{' '}
                      {(pool.referees?.length ?? 0) > 0
                        ? pool.referees!.map(r => r.lastName).join(' / ')
                        : t('poolView.add_referee')}
                    </button>
                    {(pool.referees ?? []).map(referee => {
                      const warning = refereeWarning(pool, referee);
                      return warning ? (
                        <span
                          key={referee.id}
                          className="pool-prep-referee-conflict"
                          title={warning}
                        >
                          <Icon icon={TriangleAlert} /> {referee.lastName} : {warning}
                        </span>
                      ) : null;
                    })}
                  </div>
                )}

                <div className="is-146dad">
                  {pool.fencers.map((fencer, fencerIndex) => {
                    const hasClubConflict = fencer.club
                      ? clubConflicts.has(fencer.club.trim())
                      : false;
                    // Pastille = critère de priorité 1, en orange s'il est en conflit (#1440)
                    const pillValue = primaryValue(fencer)?.trim();
                    const hasPrimaryConflict =
                      !!primaryKey && !!pillValue && primaryConflicts.has(pillValue);
                    const display = fencerDisplay?.(fencer);
                    return (
                      <div
                        key={fencer.id}
                        draggable={!locked}
                        onDragStart={() => handleDragStart(fencer, poolIndex)}
                        onDragEnd={() => {
                          setDraggedFencer(null);
                          setDropTarget(null);
                        }}
                        onDragOver={e => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (locked) return;
                          const r = e.currentTarget.getBoundingClientRect();
                          const index =
                            e.clientY < r.top + r.height / 2 ? fencerIndex : fencerIndex + 1;
                          if (dropTarget?.poolIndex !== poolIndex || dropTarget.index !== index) {
                            setDropTarget({ poolIndex, index });
                          }
                        }}
                        onDrop={e => handleDrop(e, poolIndex, dropTarget?.index ?? fencerIndex)}
                        className={`pool-prep-fencer-row${draggedFencer?.fencer.id === fencer.id ? ' pool-prep-fencer-row-dragging' : ''}${dropTarget?.poolIndex === poolIndex && dropTarget.index === fencerIndex ? ' drop-before' : ''}${dropTarget?.poolIndex === poolIndex && dropTarget.index === fencerIndex + 1 && fencerIndex === pool.fencers.length - 1 ? ' drop-after' : ''}`}
                      >
                        {!locked && <span className="pool-prep-drag-handle">⠿</span>}
                        <span className="pool-prep-position">
                          {positionOf?.(fencer) ?? fencerIndex + 1}
                        </span>
                        <span className="is-b2764b">
                          {display ? display.label : formatFencerName(fencer, namesSwapped)}
                        </span>
                        {fencer.ranking != null && fencer.ranking > 0 && (
                          <span
                            className="pool-prep-ranking"
                            title={t('pools.prep_initial_ranking')}
                          >
                            #{fencer.ranking}
                          </span>
                        )}
                        {display?.pill && (
                          <span
                            className={`pool-prep-club-pill${hasClubConflict ? ' conflict' : ''}`}
                            title={display.pillTitle ?? display.pill}
                          >
                            {display.pill}
                          </span>
                        )}
                        {!display && pillValue && (
                          <span
                            className={`pool-prep-club-pill${hasPrimaryConflict ? ' conflict' : ''}`}
                            title={[fencer.club, fencer.region, fencer.nationality]
                              .filter(Boolean)
                              .join(' — ')}
                          >
                            {primaryKey && primaryKey !== 'byClub'
                              ? pillValue
                              : shortClub(pillValue)}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {pool.fencers.length === 0 && !locked && (
                  <div className="is-ac92cf">{t('pools.prep_drop_here')}</div>
                )}
              </div>
            );
          })}
        </div>

        {/* Instructions (masquables) */}
        {!hintDismissed && !locked && (
          <div className="pool-prep-hint">
            <span>{t('pools.prep_hint')}</span>
            <button
              className="pool-prep-hint-close"
              onClick={dismissHint}
              aria-label={t('pools.prep_hide_help')}
              title={t('pools.prep_hide_help')}
            >
              ×
            </button>
          </div>
        )}

        {/* Footer */}
        <div className="pool-prep-footer is-045666">
          {!locked && (
            <div className="is-d06f59">
              <Button
                onClick={handleRestore}
                disabledReason={!canRestore() && t('disabledReason.nothing_to_undo')}
                style={{
                  fontSize: '0.875rem',
                  padding: '0.5rem 1rem',
                }}
              >
                {t('pools.prep_undo')}
              </Button>
              {canRestore() && (
                <div className="is-9a904f">
                  <div className="pool-prep-undo-bar">
                    <div
                      className={`pool-prep-undo-bar-fill${timeSinceLastChange > RESTORE_WINDOW_MINUTES * 60 - 60 ? ' expiring' : ''}`}
                      style={{
                        width: `${Math.max(0, (1 - timeSinceLastChange / (RESTORE_WINDOW_MINUTES * 60)) * 100)}%`,
                      }}
                    />
                  </div>
                  <span
                    style={{
                      fontSize: '0.75rem',
                      color:
                        timeSinceLastChange > RESTORE_WINDOW_MINUTES * 60 - 60
                          ? 'var(--color-danger)'
                          : 'var(--color-text-muted)',
                    }}
                  >
                    {t('pools.prep_window', {
                      elapsed: formatElapsedTime(timeSinceLastChange),
                      max: RESTORE_WINDOW_MINUTES,
                    })}
                  </span>
                </div>
              )}
            </div>
          )}

          {onCancelReprepare && (
            <Button
              onClick={onCancelReprepare}
              title={t('pools.prep_reprepare_cancel_title')}
              className="pool-prep-discard-btn"
              data-testid="pool-prep-reprepare-cancel"
            >
              {t('pools.prep_reprepare_cancel')}
            </Button>
          )}

          {/* Bouton déjà présent dans la barre de navigation (#945) : pas de doublon */}
          {!onLaunchActionChange && (
            <Button
              variant="primary"
              className="is-be99a9"
              onClick={handleLaunch}
              disabledReason={launchDisabled && launchDisabledReason}
            >
              {launchLabel} →
            </Button>
          )}
        </div>
      </div>
      {showMatchOrderModal && <PoolMatchOrderModal onClose={() => setShowMatchOrderModal(false)} />}
      {refereeModalPool && refereeModalIndex != null && (
        <PrepRefereeModal
          pool={refereeModalPool}
          competitionReferees={competitionReferees}
          maxRefereesPerPool={maxRefereesPerPool}
          refereeWarning={referee => refereeWarning(refereeModalPool, referee)}
          onApply={referees => {
            if (frozen) {
              // Poule lancée : écrite par le moteur, comme dans l'onglet Poules (ADR-0066) ;
              // affichée d'après l'état relu (initialPools), jamais avant la réponse
              const pool = pools[refereeModalIndex];
              if (pool) frozen.onRefereesChange?.(pool.id, referees);
            } else setPoolReferees(refereeModalIndex, referees);
            setRefereeModalIndex(null);
          }}
          onClose={() => setRefereeModalIndex(null)}
        />
      )}
    </>
  );
};

export default React.memo(PoolPrepView);
