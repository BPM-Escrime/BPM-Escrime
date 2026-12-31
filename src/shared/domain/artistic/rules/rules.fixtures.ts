/**
 * BPM - Escrime - Règlements d'essai, valeurs de #3081 § 3.4 : données de test, jamais des officiels
 * (docs/adr/0125 § 3).
 * Licensed under GPL-3.0
 */

import type { RulesCriterion, RulesMarkInput, RulesProfile } from './rulesProfile.types';

const crit = (
  id: string,
  max = 10,
  input: RulesMarkInput = { kind: 'integer' }
): RulesCriterion => ({ id, label: id, max, input });

const levels = (...points: number[]): RulesMarkInput => ({
  kind: 'levels',
  levels: points.map((p, i) => ({ label: `L${i + 1}`, points: p })),
});

const CLASSES = [
  { id: 'simple', label: 'Simple', coefficient: 0.8 },
  { id: 'complex', label: 'Complexe', coefficient: 0.9 },
  { id: 'advanced', label: 'Avancée', coefficient: 1 },
];

const base = {
  schemaVersion: 1,
  source: '#3081 § 3.4',
  builtin: false,
  fixedPenalties: [],
  formulaPenalties: [],
  cards: [],
  allowOtherReason: true,
  bonuses: [],
} as const;

export const CHOREO: RulesProfile = {
  ...base,
  id: 'choreo-test',
  name: 'Chorégraphie (essai)',
  season: '2026-2027',
  mode: 'choreo',
  unconfirmedRules: ['extremes_removal', 'timing_penalty_rounding'],
  categories: [
    {
      id: 'duel',
      label: 'Duel',
      entity: 'team',
      minFighters: 2,
      maxFighters: 2,
      timings: [{ program: 'single', minMs: 120_000, maxMs: 240_000, slotMs: 600_000 }],
      opposition: { ratio: 0.6, minFighters: 2, breathingMs: 5000 },
    },
    {
      id: 'ensemble',
      label: 'Mouvement d’ensemble',
      entity: 'team',
      minFighters: 3,
      maxFighters: 8,
      timings: [{ program: 'single', minMs: 150_000, maxMs: 210_000, slotMs: 780_000 }],
      opposition: null,
    },
  ],
  units: {
    kind: 'declaredPhrases',
    minPhrases: null,
    maxPhrases: null,
    classes: CLASSES,
    missedPhrase: 'scoreZero',
    aggregation: 'weightedPhrasesMean',
  },
  components: [
    {
      kind: 'perUnitGrid',
      id: 'n1',
      label: 'N1',
      program: 'single',
      weight: 20,
      criteria: [
        crit('actions', 3, levels(1, 2, 3)),
        crit('moves', 3, levels(1, 2, 3)),
        crit('gesture', 4, levels(2, 3, 4)),
      ],
    },
    {
      kind: 'additiveGrid',
      id: 'n2',
      label: 'N2',
      program: 'single',
      weight: 10,
      per: 'performance',
      normalization: 'scaleToWeight',
      criteria: ['story', 'scenography', 'space', 'harmony', 'interpretation'].map(id => crit(id)),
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
  formulaPenalties: [
    {
      id: 'over_duration',
      label: 'Dépassement durée',
      measure: 'overDuration',
      pointsPerStep: 1,
      step: 10_000,
      color: 'red',
      appliesTo: 'final',
    },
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
  cards: [
    {
      id: 'late_call',
      label: 'Retard à l’appel',
      color: 'yellow',
      enabled: true,
      effect: { kind: 'points', points: 0.5 },
      appliesTo: 'final',
    },
    {
      id: 'too_long',
      label: 'Dépassement durée',
      color: 'red',
      enabled: true,
      effect: { kind: 'formula', formulaPenaltyId: 'over_duration' },
      appliesTo: 'final',
    },
    {
      id: 'injury',
      label: 'Blessure',
      color: 'black',
      enabled: true,
      effect: { kind: 'elimination' },
      appliesTo: 'final',
    },
  ],
  tieBreak: [
    { kind: 'noPenalty' },
    { kind: 'componentScore', componentId: 'n1' },
    { kind: 'componentScore', componentId: 'n2' },
    { kind: 'juryDecision' },
  ],
};

export const CLASSICAL: RulesProfile = {
  ...base,
  id: 'classical-test',
  name: 'Classique (essai)',
  season: '2024-2026',
  mode: 'classical',
  unconfirmedRules: ['extremes_removal', 'level_aggregation', 'free_criteria_scale'],
  categories: [
    {
      id: 'solo',
      label: 'Solo',
      entity: 'individual',
      minFighters: 1,
      maxFighters: 1,
      timings: [
        { program: 'technique', minMs: 90_000, maxMs: 240_000, slotMs: null },
        { program: 'free', minMs: 90_000, maxMs: 240_000, slotMs: null },
      ],
      opposition: null,
    },
  ],
  units: {
    kind: 'declaredPhrases',
    minPhrases: null,
    maxPhrases: null,
    classes: CLASSES,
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
      criteria: [crit('phrase', 10, { kind: 'step', step: 0.5 })],
    },
    {
      kind: 'perUnitGrid',
      id: 'free_technical',
      label: 'Technique (Libre)',
      program: 'free',
      weight: 10,
      criteria: [crit('phrase', 10, { kind: 'step', step: 0.5 })],
    },
    {
      kind: 'additiveGrid',
      id: 'free_artistic',
      label: 'Artistique (Libre)',
      program: 'free',
      weight: 10,
      per: 'performance',
      normalization: 'scaleToWeight',
      criteria: ['scenario', 'staging', 'costumes', 'theatrical', 'physical', 'space'].map(id =>
        crit(id, 10, { kind: 'free' })
      ),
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
  tieBreak: [
    { kind: 'noPenalty' },
    { kind: 'componentScore', componentId: 'technical' },
    { kind: 'juryDecision' },
  ],
};

export const KATA: RulesProfile = {
  ...base,
  id: 'kata-test',
  name: 'Kata (essai)',
  season: '2026-2027',
  mode: 'kata',
  unconfirmedRules: ['draft_proposal'],
  categories: [
    {
      id: 'dulon',
      label: 'Dulon',
      entity: 'individual',
      minFighters: 1,
      maxFighters: 1,
      timings: (['run1', 'run2'] as const).map(program => ({
        program,
        minMs: null,
        maxMs: null,
        slotMs: null,
      })),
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
      program: 'run1',
      label: 'Technique',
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
      program: 'run2',
      label: 'Engagement',
      weight: 25,
      per: 'cell',
      normalization: 'scaleToWeight',
      criteria: [crit('fluidity'), crit('interpretation'), crit('focus', 5)],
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
    { id: 'area_exit', label: 'Sortie de l’espace', points: 5, maxCount: 3, appliesTo: 'combined' },
  ],
  cards: [
    {
      id: 'blade_ground_hit',
      label: 'Sabre qui cogne au sol',
      color: 'yellow',
      enabled: true,
      effect: { kind: 'points', points: 0.5 },
      appliesTo: 'final',
    },
  ],
  tieBreak: [
    { kind: 'lowestPenaltyPoints' },
    { kind: 'componentScore', componentId: 'technical' },
    { kind: 'componentScore', componentId: 'engagement' },
    { kind: 'juryDecision' },
  ],
};
