/**
 * BPM - Escrime - Escrime artistique : types purs (docs/adr/0087, 0002).
 * Une note absente (`null`) n'est jamais un zéro : un zéro est une note saisie.
 * Licensed under GPL-3.0
 */

export type ArtisticDiscipline = 'classical' | 'laser_choreography';
export type ScoreFormulaId = 'classical_two_programs' | 'laser_nfj_2n1_n2';
export type PhraseDifficulty = 'simple' | 'complex' | 'advanced';

/** Note saisie ; `null` = pas encore saisie (bulletin incomplet). */
export type Mark = number | null;

export interface PhraseMark {
  readonly phraseId: string;
  readonly difficulty: PhraseDifficulty;
  readonly mark: Mark;
  /** Phrase non jouée, notée zéro par décision explicite du juge : annotation, jamais un calcul. */
  readonly missing?: boolean;
}

/** Règle dont la source réglementaire n'est pas validée : le résultat est alors provisoire. */
export type UnconfirmedRule = 'extremes_removal' | 'level_aggregation' | 'free_criteria_scale';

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
}

/** Décision validée du jury (jamais un signalement provisoire). */
export interface PenaltyDecision {
  readonly id: string;
  readonly points: number;
  readonly eliminated?: boolean;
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

export type TieReason = 'no_penalty' | 'n1' | 'n2' | 'technical' | 'jury';

export interface RankedPerformance {
  readonly id: string;
  readonly rank: number;
  readonly final: number;
  /** Motif qui a départagé de la performance précédente, s'il y en a un. */
  readonly tieReason?: TieReason;
  /** Égalité que seul le jury peut trancher. */
  readonly juryRequired: boolean;
}
