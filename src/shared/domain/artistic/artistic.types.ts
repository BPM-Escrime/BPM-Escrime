/**
 * BPM - Escrime - Escrime artistique : types purs (docs/adr/0087, 0002).
 * Une note absente (`null`) n'est jamais un zéro : un zéro est une note saisie.
 * Licensed under GPL-3.0
 */

import type { RulesProfile } from './rules/rulesProfile.types';

export type ArtisticDiscipline =
  'classical' | 'laser_choreography' | 'laser_artistic' | 'laser_kata';
/**
 * `weighted_sum` : somme pondérée d'un règlement générique ; `kata_two_runs` : la même, sur les deux
 * passages d'un Kata (docs/adr/0087, 0125).
 */
export type ScoreFormulaId =
  | 'classical_two_programs'
  | 'laser_nfj_2n1_n2'
  | 'laser_elements_art20'
  | 'weighted_sum'
  | 'kata_two_runs';
export type PhraseDifficulty = 'simple' | 'complex' | 'advanced';

/** Note saisie ; `null` = pas encore saisie (bulletin incomplet). */
export type Mark = number | null;

export interface PhraseMark {
  readonly phraseId: string;
  readonly difficulty: PhraseDifficulty;
  readonly mark: Mark;
  /** Note par critère d'un règlement à grille de phrase (docs/adr/0125) ; `mark` en est la somme. */
  readonly marks?: Readonly<Record<string, Mark>>;
  /** Phrase non jouée, notée zéro par décision explicite du juge ; le calcul des profils publiés l'ignore. */
  readonly missing?: boolean;
}

/** Une passe de Kata vue par le juge : manquée, ou fautes comptées ; sans faute : `{}`. */
export interface PassMark {
  readonly missed?: boolean;
  readonly faults?: Readonly<Record<string, number>>;
}

/** « Non évalué » : réponse du juge à une connexion, jamais une saisie absente (docs/adr/0125 § 1). */
export const NOT_ASSESSED = 'not_assessed';
/** Points, `not_assessed`, ou `null` tant que le juge n'a pas répondu. */
export type ConnectionMark = number | typeof NOT_ASSESSED | null;

/** Cellule d'un Kata dans un bulletin (docs/adr/0088) : passes au passage 1, critères au passage 2. */
export interface CellMark {
  readonly cellId: string;
  /** `null` : passe pas encore notée. */
  readonly passes?: readonly (PassMark | null)[];
  readonly marks?: Readonly<Record<string, Mark>>;
  /** Connexion vers la cellule suivante ; absente : rien à noter. */
  readonly connection?: ConnectionMark;
}

/** Règle dont la source réglementaire n'est pas validée : le résultat est alors provisoire. */
export type UnconfirmedRule =
  'extremes_removal' | 'level_aggregation' | 'free_criteria_scale' | 'draft_proposal';

/** Élément technique annoncé avant la prestation (docs/adr/0124). */
export type ElementType =
  'isolated_move' | 'partial_block' | 'full_cell' | 'enriched_cell' | 'chained_cells';

export interface DeclaredElement {
  readonly elementId: string;
  readonly type: ElementType;
  /** Cellules du livret concernées (1 à 6) ; vide : mouvement hors cellule. Jamais de texte libre. */
  readonly cells: readonly number[];
  readonly baseValue: number;
}

/** Format d'une prestation artistique : repères affichés seulement, aucun contrôle. */
export type ArtisticFormat = 'solo_short' | 'solo_long' | 'duo' | 'group';

/** Catégorie d'une prestation laser : duel, bataille, mouvement d'ensemble. */
export type PerformanceCategory = 'duel' | 'battle' | 'ensemble';

export interface CategoryTiming {
  /** Durée de performance (ding de début, ding de fin), bornes incluses. */
  readonly minMs: number;
  readonly maxMs: number;
  /** Part minimale du temps d'opposition dans la durée ; null : aucune exigence. */
  readonly oppositionRatio: number | null;
  /** Combattants engagés dans un même échange pour que le temps compte comme opposition. */
  readonly minFighters: number;
}

/** Chronométrage réglementaire d'un profil (durée, temps d'opposition, respiration). */
export interface TimingRules {
  /** Temps de respiration compté après une action d'opposition. */
  readonly breathingMs: number;
  readonly categories: Readonly<Record<PerformanceCategory, CategoryTiming>>;
  /** Un point de pénalité proposé par tranche de ce temps hors des bornes de durée. */
  readonly durationPenaltyStepMs: number;
  /** Un point de pénalité proposé par tranche de cette part de la durée d'opposition manquante. */
  readonly oppositionPenaltyStepRatio: number;
}

export interface ArtisticProfile {
  readonly id: string;
  readonly version: string;
  readonly discipline: ArtisticDiscipline;
  readonly scoreFormulaId: ScoreFormulaId;
  readonly label: string;
  /** Article, page et version du règlement. */
  readonly source: string;
  readonly allowsN3: boolean;
  readonly difficultyCoefficients: Readonly<Record<PhraseDifficulty, number>>;
  readonly phraseMax: number;
  readonly artisticCriteria: readonly string[];
  readonly artisticCriterionMax: number;
  /** Pas des notes de critère (ex. 0,5) ; absent : note libre. */
  readonly criterionStep?: number;
  /** Plafond de la note technique par éléments annoncés (docs/adr/0124). */
  readonly technicalMax?: number;
  readonly bonusEnabled: boolean;
  /** Retrait de la meilleure et de la plus mauvaise note du jury (option de l'épreuve). */
  readonly extremesRemovalAllowed: boolean;
  readonly minJudgesForExtremes: number;
  readonly unconfirmed: readonly UnconfirmedRule[];
  /** Ordre des départages après la note finale. */
  readonly tieBreakers: readonly TieReason[];
}

export interface ArtisticConfig {
  readonly profileId: string;
  readonly n3Enabled?: boolean;
  readonly dropExtremes?: boolean;
  /** Règlement personnalisé figé dans l'épreuve ; absent : catalogue du dépôt (docs/adr/0125 § 5). */
  readonly rules?: RulesProfile;
  /** Révision de la bibliothèque au moment du gel. */
  readonly rulesRevision?: number;
}

/** Décision validée du jury (jamais un signalement provisoire). */
export interface PenaltyDecision {
  readonly id: string;
  readonly points: number;
  readonly eliminated?: boolean;
  /** Pénalité à formule d'un règlement générique et écart mesuré : le montant s'en recalcule. */
  readonly reason?: string;
  readonly measure?: number;
}

export type BallotStatus = 'complete' | 'incomplete';

export interface JudgeScore {
  readonly judgeId: string;
  readonly status: BallotStatus;
  readonly missing: readonly string[];
  /** Notes finales du juge ; `null` tant que le bulletin est incomplet. */
  readonly n1: number | null;
  readonly n2: number | null;
  readonly total: number | null;
}

export interface PerformanceScore {
  readonly status: BallotStatus | 'eliminated';
  readonly provisional: boolean;
  readonly judges: readonly JudgeScore[];
  /** Juges dont la note est écartée (retrait des extrêmes). */
  readonly dropped: readonly string[];
  readonly meanTotal: number | null;
  readonly meanN1: number | null;
  readonly meanN2: number | null;
  readonly penalty: number;
  readonly final: number | null;
}

export const TIE_REASONS = [
  'no_penalty',
  'lowest_penalty',
  'n1',
  'n2',
  'technical',
  'free_technical',
  'jury',
] as const;
export type TieReason = (typeof TIE_REASONS)[number];

export interface RankedPerformance {
  readonly id: string;
  readonly rank: number;
  readonly final: number;
  /** Motif qui a départagé de la performance précédente, s'il y en a un. */
  readonly tieReason?: TieReason;
  /** Égalité que seul le jury peut trancher. */
  readonly juryRequired: boolean;
}
