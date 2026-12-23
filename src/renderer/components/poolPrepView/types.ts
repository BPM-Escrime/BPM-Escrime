/**
 * BPM - Escrime - Préparation des poules : types (#2200)
 * Licensed under GPL-3.0
 */
import type { Fencer, Pool } from '../../../shared/types';
import type { RefereeingSettings } from '../../../shared/types';
import type { SeparationCriterionKey } from '../../../shared/domain/pools/poolDistribution';
import type { PoolBoutOrderMode } from '../../../shared/domain/pools/poolBoutOrder';
import type { PoolDistributionMode } from '../../../shared/domain/pools/poolDraw';
import type { PoolPreparation } from '../../../shared/api/events';
import type { PoolRefereePick } from '../pool/refereePicks';

export interface PoolPrepViewProps {
  fencers: Fencer[];
  /** Épreuve : arbitres de la salle et proposition du moteur (absente hors moteur : pas d'arbitre) */
  competitionId?: string;
  /**
   * Arbitres prévus à la préparation (défaut : oui). Non quand le moteur tire lui-même
   * (ordre d'entrée provisoire, ADR-0048) : la composition n'est pas envoyée (ADR-0053)
   */
  refereePlanning?: boolean;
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
  /** Pistes par poule de la formule (poule dédoublée, docs/adr/0074 §1) ; 1 par défaut */
  stripsPerPool?: number;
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
  /** Arbitres d'une poule lancée avec leur rôle, écrits par le moteur comme dans l'onglet Poules */
  onRefereesChange?: (poolId: string, picks: PoolRefereePick[]) => void;
}

export interface PoolPrepLaunchAction {
  label: string;
  disabled: boolean;
  /** Pourquoi le lancement est impossible (#2638) */
  disabledReason?: string;
  action: () => void;
}

export interface PoolStateSnapshot {
  pools: Pool[];
  poolCount: number;
  minFencersPerPool: number;
  maxFencersPerPool: number;
}

export interface SeparationCriterion {
  key: SeparationCriterionKey | 'byLevel' | 'byRanking';
  label: string;
  enabled: boolean;
}

export interface DraggedFencer {
  fencer: Fencer;
  poolIndex: number;
}

export interface DropTarget {
  poolIndex: number;
  index: number;
}
