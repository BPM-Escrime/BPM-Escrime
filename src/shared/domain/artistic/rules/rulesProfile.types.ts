/**
 * BPM - Escrime - Règlement artistique générique : document `RulesProfile` (docs/adr/0125 § 1).
 * Une donnée, jamais du code : formules, agrégations et effets viennent de listes fermées.
 * Montants positifs (un retrait se lit en points à déduire), temps en ms, taux entre 0 et 1.
 * Licensed under GPL-3.0
 */

import type { ConnectionMark, Mark, PassMark } from '../artistic.types';
import type { ArtisticProgram } from '../artisticState';
import type { CardColor } from '../incidents';

/** Kata : deux passages d'un individuel ; choreo : une prestation ; classical : deux programmes. */
export type RulesMode = 'kata' | 'choreo' | 'classical';

/**
 * Points du règlement sans source validée : le résultat qui en dépend est provisoire
 * (docs/adr/0087). `phrase_marks` : barème et pas des notes de phrase ; `final_floor` : plancher à
 * zéro ; `category_limits` (effectifs, durées, créneaux) et `jury_size` : repères, hors du calcul.
 */
export const UNCONFIRMED_RULES_TOPICS = [
  'extremes_removal',
  'level_aggregation',
  'free_criteria_scale',
  'draft_proposal',
  'timing_penalty_rounding',
  'phrase_marks',
  // pas des notes de critère sans article (N2 entier, #3081 § 3.4 B)
  'criteria_step',
  'final_floor',
  'category_limits',
  'jury_size',
] as const;
export type UnconfirmedRulesTopic = (typeof UNCONFIRMED_RULES_TOPICS)[number];

/** Durées d'un programme ; `null` : aucune borne. */
export interface RulesTiming {
  readonly program: ArtisticProgram;
  readonly minMs: number | null;
  readonly maxMs: number | null;
  /** Créneau total (montage, prestation, démontage). */
  readonly slotMs: number | null;
}

export interface RulesOpposition {
  /** Part minimale du temps d'opposition dans la durée. */
  readonly ratio: number;
  readonly minFighters: number;
  readonly breathingMs: number;
}

export interface RulesCategory {
  readonly id: string;
  readonly label: string;
  readonly entity: 'individual' | 'team';
  readonly minFighters: number;
  readonly maxFighters: number;
  readonly timings: readonly RulesTiming[];
  readonly opposition: RulesOpposition | null;
}

export interface RulesCell {
  readonly id: string;
  readonly label: string;
  readonly passCount: number;
  readonly points: number;
}

export interface RulesPhraseClass {
  readonly id: string;
  readonly label: string;
  readonly coefficient: number;
}

export type RulesUnits =
  | { readonly kind: 'fixedCells'; readonly cells: readonly RulesCell[] }
  | {
      readonly kind: 'declaredPhrases';
      /** Repères de saisie : le calcul n'impose aucun nombre de phrases. */
      readonly minPhrases: number | null;
      readonly maxPhrases: number | null;
      readonly classes: readonly RulesPhraseClass[];
      /** Phrase déclarée non jouée par le juge : zéro compté, ou retirée de la moyenne. */
      readonly missedPhrase: 'scoreZero' | 'excludeFromMean';
      readonly aggregation: 'weightedPhrasesMean' | 'levelAggregatedMean';
    };

export type RulesMarkInput =
  | { readonly kind: 'free' }
  | { readonly kind: 'integer' }
  | { readonly kind: 'step'; readonly step: number }
  | {
      readonly kind: 'levels';
      readonly levels: readonly { readonly label: string; readonly points: number }[];
    };

export interface RulesCriterion {
  readonly id: string;
  readonly label: string;
  readonly max: number;
  readonly input: RulesMarkInput;
}

export interface RulesDeduction {
  readonly id: string;
  readonly label: string;
  readonly points: number;
}

interface ComponentBase {
  readonly id: string;
  readonly label: string;
  readonly program: ArtisticProgram;
  /** Maximum de la composante dans l'échelle combinée. */
  readonly weight: number;
}

/** Chaque passe vaut une part égale de sa cellule, moins ses fautes ; jamais de cellule négative. */
export interface SubtractiveComponent extends ComponentBase {
  readonly kind: 'subtractive';
  readonly deductions: readonly RulesDeduction[];
  /** Répétitions d'une même faute dans une passe ; `null` : illimité. */
  readonly maxRepeatsPerPass: number | null;
}

/**
 * Note de la connexion déclarée après une cellule (docs/adr/0125 § 1) : son niveau le plus haut
 * s'ajoute au maximum de la grille ; « non évalué » n'ajoute ni points ni maximum.
 */
export interface RulesConnection {
  readonly label: string;
  /** Points possibles, négatifs admis. */
  readonly levels: readonly { readonly label: string; readonly points: number }[];
  readonly notAssessed: boolean;
}

/** Critères notés une fois par prestation ou par cellule. */
export interface AdditiveGridComponent extends ComponentBase {
  readonly kind: 'additiveGrid';
  readonly per: 'performance' | 'cell';
  readonly normalization: 'scaleToWeight' | 'none';
  readonly criteria: readonly RulesCriterion[];
  /** Kata seulement ; absent : aucune connexion notée. */
  readonly connection?: RulesConnection;
}

/** Critères notés pour chaque phrase, pondérés par la classe de la phrase, ramenés au poids. */
export interface PerUnitGridComponent extends ComponentBase {
  readonly kind: 'perUnitGrid';
  readonly criteria: readonly RulesCriterion[];
}

export type RulesComponent = SubtractiveComponent | AdditiveGridComponent | PerUnitGridComponent;

export interface RulesJurySize {
  readonly min: number;
  readonly max: number;
}

export interface RulesJury {
  readonly regional: RulesJurySize | null;
  readonly national: RulesJurySize | null;
  readonly extremesRemovalAllowed: boolean;
  readonly minJudgesForExtremes: number;
  /** Extrêmes retirés sur la note combinée du juge, ou composante par composante. */
  readonly extremesStage: 'onCombined' | 'perComponent';
}

export interface RulesCombination {
  readonly formula: 'weightedSum' | 'classicalTwoPrograms';
  readonly combinedScaleMax: number;
  /** Diviseur de la note combinée (Kata : 5, pour une note sur 20) ; `null` : aucun. */
  readonly finalDivisor: number | null;
  readonly combinedFloorZero: boolean;
  readonly finalFloorZero: boolean;
  /** Affichage seulement : le calcul n'arrondit jamais. */
  readonly displayDecimals: number;
}

/** Sur la note combinée (avant le diviseur) ou sur la note finale. */
export type RulesAppliesTo = 'combined' | 'final';

export interface RulesFixedPenalty {
  readonly id: string;
  readonly label: string;
  readonly points: number;
  /** Occurrences déduites au plus ; `null` : illimité. */
  readonly maxCount: number | null;
  readonly appliesTo: RulesAppliesTo;
}

/** Points par tranche entamée d'un écart de chronométrage. */
export interface RulesFormulaPenalty {
  readonly id: string;
  readonly label: string;
  readonly measure: 'overDuration' | 'underDuration' | 'missingOpposition';
  readonly pointsPerStep: number;
  /** Tranche : ms pour une durée, part de la durée pour l'opposition. */
  readonly step: number;
  readonly color: CardColor;
  readonly appliesTo: RulesAppliesTo;
}

export type RulesCardEffect =
  | { readonly kind: 'points'; readonly points: number }
  | { readonly kind: 'formula'; readonly formulaPenaltyId: string }
  | { readonly kind: 'elimination' };

export interface RulesCard {
  readonly id: string;
  readonly label: string;
  readonly color: CardColor;
  readonly enabled: boolean;
  readonly effect: RulesCardEffect;
  readonly appliesTo: RulesAppliesTo;
}

/** Points ajoutés à la note finale ; règlement personnalisé seulement (docs/adr/0087). */
export interface RulesBonus {
  readonly id: string;
  readonly label: string;
  readonly points: number;
  readonly maxCount: number | null;
}

export type RulesTieBreak =
  | { readonly kind: 'noPenalty' }
  | { readonly kind: 'lowestPenaltyPoints' }
  | { readonly kind: 'componentScore'; readonly componentId: string }
  | { readonly kind: 'juryDecision' };

export interface RulesProfile {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly season: string;
  /** Livret, article et version du règlement. */
  readonly source: string;
  readonly mode: RulesMode;
  /** Règlement officiel livré avec BPM : ni modifiable ni supprimable. */
  readonly builtin: boolean;
  readonly unconfirmedRules: readonly UnconfirmedRulesTopic[];
  readonly categories: readonly RulesCategory[];
  readonly units: RulesUnits;
  readonly components: readonly RulesComponent[];
  readonly jury: RulesJury;
  readonly combination: RulesCombination;
  readonly fixedPenalties: readonly RulesFixedPenalty[];
  readonly formulaPenalties: readonly RulesFormulaPenalty[];
  readonly cards: readonly RulesCard[];
  /** Ouvre le motif libre `other`, au montant fixé par l'autorité (docs/adr/0090 § 4). */
  readonly allowOtherReason: boolean;
  readonly bonuses: readonly RulesBonus[];
  readonly tieBreak: readonly RulesTieBreak[];
}

export type RulesMarks = Readonly<Record<string, Mark>>;

export interface RulesPhraseMarks {
  readonly phraseId: string;
  readonly classId: string;
  readonly marks: RulesMarks;
  /** Phrase non jouée, décision explicite du juge : suit `missedPhrase`, ses notes sont ignorées. */
  readonly missing?: boolean;
}

/** Bulletin d'un juge pour un programme. Une saisie absente ou `null` n'est jamais un zéro. */
export interface RulesBallot {
  readonly judgeId: string;
  /** Programme noté ; absent : prestation à programme unique. */
  readonly program?: ArtisticProgram;
  readonly phrases?: readonly RulesPhraseMarks[];
  /** Passes par cellule. */
  readonly passes?: Readonly<Record<string, readonly (PassMark | null)[]>>;
  /** Critères par prestation : composante, puis critère. */
  readonly criteria?: Readonly<Record<string, RulesMarks>>;
  /** Critères par cellule : composante, cellule, puis critère. */
  readonly cellCriteria?: Readonly<Record<string, Readonly<Record<string, RulesMarks>>>>;
  /** Connexions déclarées, par cellule qui les précède ; `null` : pas encore notée. */
  readonly connections?: Readonly<Record<string, ConnectionMark>>;
}

/** Décision validée du jury sur un motif du règlement, jamais un signalement (docs/adr/0087). */
export interface RulesSanction {
  readonly decisionId: string;
  /** Pénalité fixe, carton, formule du règlement, ou `other`. */
  readonly reason: string;
  /** Écart mesuré, pour un motif à formule : ms, ou part de la durée. */
  readonly measure?: number;
  /** Lus pour `other` seulement : le catalogue prime. */
  readonly points?: number;
  readonly eliminated?: boolean;
}
