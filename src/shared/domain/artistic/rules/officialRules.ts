/**
 * BPM - Escrime - Règlements officiels au format générique (docs/adr/0125 § 3) : constantes figées,
 * jamais écrites en base. Une valeur corrigée ou une nouvelle saison = un nouvel identifiant.
 * Valeurs de #3081 § 3.4 ; ce qui n'a pas d'article validé est listé dans `unconfirmedRules`.
 * Licensed under GPL-3.0
 */

import { LASER_PENALTY_REASONS } from '../incidents';
import { deepFreeze } from '../profiles';
import type { ArtisticProgram } from '../artisticState';
import type {
  RulesCard,
  RulesCriterion,
  RulesMarkInput,
  RulesProfile,
  RulesTiming,
} from './rulesProfile.types';

const INTEGER: RulesMarkInput = { kind: 'integer' };
const HALF: RulesMarkInput = { kind: 'step', step: 0.5 };
const FREE: RulesMarkInput = { kind: 'free' };
const levels = (...points: number[]): RulesMarkInput => ({
  kind: 'levels',
  levels: points.map((p, i) => ({ label: ['Faible', 'Correct', 'Bon'][i], points: p })),
});

const criterion = (id: string, label: string, input: RulesMarkInput, max = 10): RulesCriterion => ({
  id,
  label,
  max,
  input,
});

const timing = (
  program: ArtisticProgram,
  min: number | null,
  max: number | null,
  slot: number | null
): RulesTiming => {
  const ms = (s: number | null) => (s === null ? null : s * 1000);
  return { program, minMs: ms(min), maxMs: ms(max), slotMs: ms(slot) };
};

const card = (id: string, label: string, color: RulesCard['color'], points = 0): RulesCard => ({
  id,
  label,
  color,
  enabled: true,
  effect: color === 'black' ? { kind: 'elimination' } : { kind: 'points', points },
  appliesTo: 'final',
});

const PHRASE_CLASSES = [
  { id: 'simple', label: 'Simple', coefficient: 0.8 },
  { id: 'complex', label: 'Complexe', coefficient: 0.9 },
  { id: 'advanced', label: 'Avancée', coefficient: 1 },
];

/** −1 par tranche de 10 s entamée, au-dessus et au-dessous des bornes de durée. */
const DURATION_PENALTIES = [
  {
    id: 'over_duration',
    label: 'Dépassement de durée',
    measure: 'overDuration',
    pointsPerStep: 1,
    step: 10_000,
    color: 'red',
    appliesTo: 'final',
  },
  {
    id: 'under_duration',
    label: 'Durée insuffisante',
    measure: 'underDuration',
    pointsPerStep: 1,
    step: 10_000,
    color: 'red',
    appliesTo: 'final',
  },
] as const;

const COMMON = {
  schemaVersion: 1,
  builtin: true,
  allowOtherReason: true,
  bonuses: [],
} as const;

/** Livret 5 : aucun article validé, tout le document est provisoire. */
export const KATA_LASER_2026_2027 = deepFreeze<RulesProfile>({
  ...COMMON,
  id: 'kata-laser-2026-2027',
  name: 'Kata Laser 26-27',
  season: '2026-2027',
  source: 'Livret 5, juin 2026, d’après #3081 § 3.4 A ; articles non validés',
  mode: 'kata',
  unconfirmedRules: ['draft_proposal', 'timing_penalty_rounding'],
  categories: [
    {
      id: 'dulon',
      label: 'Dulon',
      entity: 'individual',
      minFighters: 1,
      maxFighters: 1,
      timings: [timing('run1', null, null, null), timing('run2', null, null, null)],
      opposition: null,
    },
  ],
  units: {
    kind: 'fixedCells',
    cells: [1, 2, 3, 4, 5, 6].map(n => ({
      id: `c${n}`,
      label: `Cellule ${n} — Forme ${n}`,
      passCount: 6,
      points: 12.5,
    })),
  },
  components: [
    {
      kind: 'subtractive',
      id: 'technical',
      label: 'Technique',
      program: 'run1',
      weight: 75,
      maxRepeatsPerPass: null,
      deductions: [
        { id: 'form', label: 'Forme', points: 1.5 },
        { id: 'trajectory', label: 'Trajectoires de lame', points: 1 },
        { id: 'posture', label: 'Posture', points: 0.5 },
        { id: 'coordination', label: 'Coordination bras/jambe', points: 0.5 },
        { id: 'position', label: 'Positionnement espace', points: 0.25 },
      ],
    },
    {
      kind: 'additiveGrid',
      id: 'engagement',
      label: 'Engagement',
      program: 'run2',
      weight: 25,
      per: 'cell',
      normalization: 'scaleToWeight',
      criteria: [
        criterion('fluidity', 'Fluidité, rythme et intensité', INTEGER),
        criterion('interpretation', 'Interprétation et implication', INTEGER),
        criterion('focus', 'Concentration et respiration', INTEGER, 5),
      ],
    },
  ],
  jury: {
    regional: { min: 2, max: 4 },
    national: { min: 3, max: 6 },
    extremesRemovalAllowed: false,
    minJudgesForExtremes: 3,
    extremesStage: 'perComponent',
  },
  combination: {
    formula: 'weightedSum',
    combinedScaleMax: 100,
    finalDivisor: 5,
    combinedFloorZero: true,
    finalFloorZero: true,
    displayDecimals: 2,
  },
  fixedPenalties: [
    {
      id: 'salute_forgotten',
      label: 'Oubli de salut',
      points: 10,
      maxCount: null,
      appliesTo: 'combined',
    },
    {
      id: 'area_exit',
      label: 'Sortie de l’espace de démonstration',
      points: 5,
      maxCount: 3,
      appliesTo: 'combined',
    },
  ],
  formulaPenalties: DURATION_PENALTIES,
  cards: [
    card('late_call', 'Retard à l’appel', 'yellow', 0.5),
    card('blade_ground_hit', 'Sabre laser qui cogne au sol', 'yellow', 0.5),
    card('self_touch', 'Se toucher soi-même avec la lame', 'yellow', 0.5),
    card('blade_held_or_dropped', 'Tenue par la lame ou chute du sabre', 'red', 1),
    card('imposed_gesture_forgotten', 'Oubli d’un geste imposé', 'red', 1),
    card('dangerous_execution', 'Mise en danger', 'red', 1),
    card('claim_invalidated', 'Réclamation invalidée', 'red', 1),
    card('injury', 'Blessure causée par une arme', 'black'),
    card('unsporting_conduct', 'Faute contre l’esprit sportif', 'black'),
    card('stage_abandoned', 'Abandon sans autorisation', 'black'),
  ],
  tieBreak: [
    { kind: 'lowestPenaltyPoints' },
    { kind: 'componentScore', componentId: 'technical' },
    { kind: 'componentScore', componentId: 'engagement' },
    { kind: 'juryDecision' },
  ],
});

/** Kata avec le critère facultatif « connexions » de #3081 § 3.4 A ; tout le reste est identique. */
export const KATA_LASER_2026_2027_R2 = deepFreeze<RulesProfile>({
  ...KATA_LASER_2026_2027,
  id: 'kata-laser-2026-2027-r2',
  name: 'Kata Laser 26-27 avec connexions',
  components: KATA_LASER_2026_2027.components.map(c =>
    c.kind === 'additiveGrid'
      ? {
          ...c,
          connection: {
            label: 'Connexion',
            levels: [2, 1, 0, -1].map(points => ({ label: String(points), points })),
            notAssessed: true,
          },
        }
      : c
  ),
});

/** Libellés du tableau du Livret 4 ; couleurs et points viennent du catalogue publié. */
const CHOREO_CARD_LABELS: Readonly<Record<string, string>> = {
  involuntary_contact: 'Contact involontaire',
  setup_time_exceeded: 'Dépassement du temps de montage ou de démontage',
  late_call: 'Retard à l’appel',
  involuntary_stage_exit: 'Sortie involontaire de scène',
  lit_blade_grabbed: 'Saisie de la lame allumée',
  uncontrolled_stage_exit: 'Sortie non maîtrisée d’un élément ou d’une arme',
  extra_touching_weapon: 'Figurant touchant une arme',
  dangerous_execution: 'Exécution dangereuse',
  outfit_non_compliant: 'Tenue non conforme',
  claim_invalidated: 'Réclamation invalidée',
  injury: 'Blessure',
  assistant_intervention: 'Intervention d’un assistant plateau',
  unsporting_conduct: 'Faute contre l’esprit sportif ou absence de salut',
  stage_abandoned: 'Abandon de scène',
};

export const CHOREO_LASER_2026_2027_R2 = deepFreeze<RulesProfile>({
  ...COMMON,
  id: 'choreo-laser-2026-2027-r2',
  name: 'Chorégraphie Laser 26-27',
  season: '2026-2027',
  source: 'Livret 4, combat chorégraphié, saison 2026-2027, d’après #3081 § 3.4 B',
  mode: 'choreo',
  unconfirmedRules: [
    'extremes_removal',
    'timing_penalty_rounding',
    'phrase_marks',
    'criteria_step',
    'final_floor',
    'category_limits',
    'jury_size',
  ],
  categories: [
    {
      id: 'duel',
      label: 'Duel',
      entity: 'team',
      minFighters: 2,
      maxFighters: 2,
      timings: [timing('single', 120, 240, 600)],
      opposition: { ratio: 0.6, minFighters: 2, breathingMs: 5000 },
    },
    {
      id: 'battle',
      label: 'Bataille',
      entity: 'team',
      minFighters: 3,
      maxFighters: 6,
      timings: [timing('single', 240, 420, 780)],
      opposition: { ratio: 0.5, minFighters: 3, breathingMs: 5000 },
    },
    {
      id: 'ensemble',
      label: 'Mouvement d’ensemble',
      entity: 'team',
      minFighters: 3,
      maxFighters: 8,
      timings: [timing('single', 150, 210, 780)],
      opposition: null,
    },
  ],
  units: {
    kind: 'declaredPhrases',
    minPhrases: null,
    maxPhrases: null,
    classes: PHRASE_CLASSES,
    missedPhrase: 'scoreZero',
    aggregation: 'weightedPhrasesMean',
  },
  components: [
    {
      kind: 'perUnitGrid',
      id: 'n1',
      label: 'N1 — Technique',
      program: 'single',
      weight: 20,
      criteria: [
        criterion('actions', 'Actions', levels(1, 2, 3), 3),
        criterion('moves', 'Mouvements', levels(1, 2, 3), 3),
        criterion('gesture', 'Gestuelle', levels(2, 3, 4), 4),
      ],
    },
    {
      kind: 'additiveGrid',
      id: 'n2',
      label: 'N2 — Artistique',
      program: 'single',
      weight: 10,
      per: 'performance',
      normalization: 'scaleToWeight',
      criteria: [
        criterion('story', 'Compréhension de l’histoire', INTEGER),
        criterion('scenography', 'Scénographie', INTEGER),
        criterion('space', 'Gestion de l’espace scénique', INTEGER),
        criterion('harmony', 'Harmonie entre les combattants', INTEGER),
        criterion('interpretation', 'Interprétation', INTEGER),
      ],
    },
  ],
  jury: {
    regional: { min: 2, max: 4 },
    national: { min: 5, max: 8 },
    extremesRemovalAllowed: true,
    minJudgesForExtremes: 4,
    extremesStage: 'onCombined',
  },
  combination: {
    formula: 'weightedSum',
    combinedScaleMax: 30,
    finalDivisor: null,
    combinedFloorZero: false,
    finalFloorZero: true,
    displayDecimals: 2,
  },
  fixedPenalties: [],
  formulaPenalties: [
    ...DURATION_PENALTIES,
    {
      id: 'missing_opposition',
      label: 'Opposition manquante',
      measure: 'missingOpposition',
      pointsPerStep: 1,
      step: 0.05,
      color: 'red',
      appliesTo: 'final',
    },
  ],
  cards: LASER_PENALTY_REASONS.filter(r => r.code in CHOREO_CARD_LABELS).map(r =>
    card(r.code, CHOREO_CARD_LABELS[r.code], r.color, r.points ?? 0)
  ),
  tieBreak: [
    { kind: 'noPenalty' },
    { kind: 'componentScore', componentId: 'n1' },
    { kind: 'componentScore', componentId: 'n2' },
    { kind: 'juryDecision' },
  ],
});

/** Durées indicatives de #3081 : 90 à 240 s par programme, sans pénalité. */
const classicalCategory = (
  id: string,
  label: string,
  minFighters: number,
  maxFighters: number
) => ({
  id,
  label,
  entity: maxFighters === 1 ? ('individual' as const) : ('team' as const),
  minFighters,
  maxFighters,
  timings: [timing('technique', 90, 240, null), timing('free', 90, 240, null)],
  opposition: null,
});

export const CLASSICAL_FFE_V4_1_R2 = deepFreeze<RulesProfile>({
  ...COMMON,
  id: 'classical-ffe-v4.1-r2',
  name: 'Escrime Artistique FFE v4.1 (r2)',
  season: '2024-2026',
  source:
    'FFE, Règlement des championnats d’escrime artistique, v4.1, juin 2024, d’après #3081 § 3.4 C',
  mode: 'classical',
  unconfirmedRules: [
    'extremes_removal',
    'level_aggregation',
    'free_criteria_scale',
    'phrase_marks',
    'final_floor',
    'category_limits',
  ],
  categories: [
    classicalCategory('solo', 'Solo', 1, 1),
    classicalCategory('duel', 'Duel', 2, 2),
    classicalCategory('battle', 'Bataille', 3, 8),
    classicalCategory('ensemble', 'Ensemble', 3, 12),
  ],
  units: {
    kind: 'declaredPhrases',
    minPhrases: null,
    maxPhrases: null,
    classes: PHRASE_CLASSES,
    missedPhrase: 'scoreZero',
    aggregation: 'levelAggregatedMean',
  },
  components: [
    {
      kind: 'perUnitGrid',
      id: 'technical',
      label: 'Technique',
      program: 'technique',
      weight: 10,
      criteria: [criterion('phrase', 'Phrase d’armes', HALF)],
    },
    {
      kind: 'perUnitGrid',
      id: 'free_technical',
      label: 'Technique (Libre)',
      program: 'free',
      weight: 10,
      criteria: [criterion('phrase', 'Phrase d’armes', HALF)],
    },
    {
      kind: 'additiveGrid',
      id: 'free_artistic',
      label: 'Artistique (Libre)',
      program: 'free',
      weight: 10,
      per: 'performance',
      normalization: 'scaleToWeight',
      criteria: [
        criterion('scenario', 'Scénario', FREE),
        criterion('staging', 'Mise en scène', FREE),
        criterion('costumes', 'Costumes et accessoires', FREE),
        criterion('theatrical', 'Performance théâtrale', FREE),
        criterion('physical', 'Performance corporelle', FREE),
        criterion('space', 'Occupation de l’espace scénique', FREE),
      ],
    },
  ],
  jury: {
    regional: null,
    national: null,
    extremesRemovalAllowed: true,
    minJudgesForExtremes: 3,
    extremesStage: 'onCombined',
  },
  combination: {
    formula: 'classicalTwoPrograms',
    combinedScaleMax: 10,
    finalDivisor: null,
    combinedFloorZero: false,
    finalFloorZero: true,
    displayDecimals: 2,
  },
  fixedPenalties: [],
  formulaPenalties: [],
  cards: [],
  tieBreak: [
    { kind: 'noPenalty' },
    { kind: 'componentScore', componentId: 'technical' },
    { kind: 'juryDecision' },
  ],
});

export const OFFICIAL_RULES_PROFILES: readonly RulesProfile[] = Object.freeze([
  KATA_LASER_2026_2027,
  KATA_LASER_2026_2027_R2,
  CHOREO_LASER_2026_2027_R2,
  CLASSICAL_FFE_V4_1_R2,
]);

export const getOfficialRules = (id: string): RulesProfile | undefined =>
  OFFICIAL_RULES_PROFILES.find(p => p.id === id);
