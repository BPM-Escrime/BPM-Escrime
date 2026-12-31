/**
 * BPM - Escrime - Invariants croisés d'un règlement (docs/adr/0125 § 1, 0087, 0090 § 4). La forme
 * du document (types, champs inconnus) relève du schéma du contrat, pas de ce module.
 * Licensed under GPL-3.0
 */

import type { ArtisticProgram } from '../artisticState';
import { OTHER_REASON } from '../incidents';
import type {
  RulesCategory,
  RulesComponent,
  RulesCriterion,
  RulesProfile,
} from './rulesProfile.types';

export type RulesIssueCode =
  | 'duplicate_id'
  | 'reserved_id'
  | 'number_invalid'
  | 'range_invalid'
  | 'mode_units_mismatch'
  | 'mode_formula_mismatch'
  | 'mode_components_mismatch'
  | 'program_invalid'
  | 'entity_invalid'
  | 'cells_weight_mismatch'
  | 'criteria_weight_mismatch'
  | 'components_scale_mismatch'
  | 'criterion_levels_invalid'
  | 'connection_invalid'
  | 'elimination_not_black'
  | 'formula_reference_invalid'
  | 'tie_break_component_unknown'
  | 'tie_break_jury_not_last'
  | 'builtin_bonus'
  | 'builtin_exclude_from_mean'
  | 'builtin_criteria_mismatch'
  | 'builtin_classical_catalog';

export interface RulesIssue {
  readonly code: RulesIssueCode;
  /** Élément en cause (identifiant ou section) ; jamais une phrase. */
  readonly at: string;
}

const EPS = 1e-9;
const same = (a: number, b: number) => Math.abs(a - b) <= EPS;
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const positive = (n: number) => Number.isFinite(n) && n > 0;
const count = (n: number) => Number.isInteger(n) && n >= 1;

const PROGRAMS: Readonly<Record<RulesProfile['mode'], readonly ArtisticProgram[]>> = {
  kata: ['run1', 'run2'],
  choreo: ['single'],
  classical: ['technique', 'free'],
};

/** Programmes d'un mode (docs/adr/0088). */
export const programsOfRules = (profile: Pick<RulesProfile, 'mode'>): readonly ArtisticProgram[] =>
  PROGRAMS[profile.mode];

/** Somme des maximums de critères : la note brute maximale d'une phrase, cellule ou prestation. */
export const rawMaxOf = (criteria: readonly RulesCriterion[]): number =>
  sum(criteria.map(c => c.max));

type Report = (code: RulesIssueCode, at: string) => void;

function checkIds(p: RulesProfile, report: Report): void {
  const unique = (ids: readonly string[]) => {
    ids.forEach((id, i) => {
      if (ids.indexOf(id) !== i) report('duplicate_id', id);
    });
  };
  unique(p.categories.map(c => c.id));
  unique(p.components.map(c => c.id));
  unique(
    p.units.kind === 'fixedCells' ? p.units.cells.map(c => c.id) : p.units.classes.map(c => c.id)
  );
  for (const c of p.components)
    unique(c.kind === 'subtractive' ? c.deductions.map(d => d.id) : c.criteria.map(x => x.id));
  // Un motif désigne une seule sanction, toutes familles confondues
  const reasons = [...p.fixedPenalties, ...p.formulaPenalties, ...p.cards, ...p.bonuses];
  unique(reasons.map(x => x.id));
  if (reasons.some(x => x.id === OTHER_REASON)) report('reserved_id', OTHER_REASON);
}

function checkCategory(p: RulesProfile, c: RulesCategory, report: Report): void {
  if (!count(c.minFighters) || !count(c.maxFighters)) report('number_invalid', c.id);
  if (c.minFighters > c.maxFighters) report('range_invalid', c.id);
  if (
    (p.mode === 'kata' && c.entity !== 'individual') ||
    (p.mode === 'choreo' && c.entity !== 'team')
  )
    report('entity_invalid', c.id);
  const expected = programsOfRules(p);
  const programs = c.timings.map(t => t.program);
  if (programs.length !== expected.length || !expected.every(x => programs.includes(x)))
    report('program_invalid', c.id);
  for (const t of c.timings) {
    if ([t.minMs, t.maxMs, t.slotMs].some(n => n !== null && !positive(n)))
      report('number_invalid', c.id);
    if (
      (t.minMs !== null && t.maxMs !== null && t.minMs > t.maxMs) ||
      (t.slotMs !== null && t.maxMs !== null && t.slotMs < t.maxMs)
    )
      report('range_invalid', c.id);
  }
  const o = c.opposition;
  if (!o) return;
  if (!positive(o.ratio) || o.ratio > 1 || !count(o.minFighters) || !(o.breathingMs >= 0))
    report('number_invalid', c.id);
  if (o.minFighters > c.maxFighters) report('range_invalid', c.id);
}

function checkCriterion(c: RulesCriterion, report: Report): void {
  if (!positive(c.max)) report('number_invalid', c.id);
  if (c.input.kind === 'step' && !positive(c.input.step)) report('number_invalid', c.id);
  if (c.input.kind !== 'levels') return;
  const points = c.input.levels.map(l => l.points);
  if (points.some(n => !(n >= 0)) || !same(Math.max(...points), c.max))
    report('criterion_levels_invalid', c.id);
}

function checkComponent(p: RulesProfile, c: RulesComponent, report: Report): void {
  if (!positive(c.weight)) report('number_invalid', c.id);
  if (!programsOfRules(p).includes(c.program)) report('program_invalid', c.id);
  if (c.kind === 'subtractive') {
    if (c.deductions.some(d => !positive(d.points))) report('number_invalid', c.id);
    if (c.maxRepeatsPerPass !== null && !count(c.maxRepeatsPerPass)) report('number_invalid', c.id);
    const cells = p.units.kind === 'fixedCells' ? p.units.cells : [];
    if (!same(sum(cells.map(x => x.points)), c.weight)) report('cells_weight_mismatch', c.id);
    return;
  }
  if (c.criteria.length === 0) report('number_invalid', c.id);
  c.criteria.forEach(x => checkCriterion(x, report));
  if (c.kind === 'additiveGrid') {
    if (c.connection) {
      const points = c.connection.levels.map(l => l.points);
      // Le maximum varie avec les connexions déclarées : seule la mise au poids garde l'échelle
      const fits = c.per === 'cell' && c.normalization === 'scaleToWeight';
      if (!fits || points.some(n => !Number.isFinite(n)) || !(Math.max(...points) > 0))
        report('connection_invalid', c.id);
    }
    const cells = p.units.kind === 'fixedCells' ? p.units.cells.length : 0;
    if (c.per === 'cell' && cells === 0) report('mode_units_mismatch', c.id);
    // Sans mise à l'échelle, le poids est le maximum brut
    const raw = rawMaxOf(c.criteria) * (c.per === 'cell' ? cells : 1);
    if (c.normalization === 'none' && !same(raw, c.weight))
      report('criteria_weight_mismatch', c.id);
  }
}

/** Composantes permises par mode : aucune place pour une note N3 ni pour `2×N1+N2` en classique. */
function componentsFit(p: RulesProfile): boolean {
  const n = (kind: RulesComponent['kind'], program?: ArtisticProgram) =>
    p.components.filter(c => c.kind === kind && (program === undefined || c.program === program))
      .length;
  const total = p.components.length;
  // Passage 1 : la technique ; passage 2 : une ou plusieurs grilles
  if (p.mode === 'kata')
    return n('subtractive', 'run1') === 1 && total > 1 && n('additiveGrid', 'run2') === total - 1;
  if (p.mode === 'choreo') return total === 2 && n('perUnitGrid') === 1 && n('additiveGrid') === 1;
  return (
    total === 3 &&
    n('perUnitGrid', 'technique') === 1 &&
    n('perUnitGrid', 'free') === 1 &&
    n('additiveGrid', 'free') === 1
  );
}

function checkCombination(p: RulesProfile, report: Report): void {
  const { formula, combinedScaleMax, finalDivisor } = p.combination;
  if (!positive(combinedScaleMax) || (finalDivisor !== null && !positive(finalDivisor)))
    report('number_invalid', 'combination');
  if (p.units.kind !== (p.mode === 'kata' ? 'fixedCells' : 'declaredPhrases'))
    report('mode_units_mismatch', 'units');
  if (formula !== (p.mode === 'classical' ? 'classicalTwoPrograms' : 'weightedSum'))
    report('mode_formula_mismatch', 'combination');
  if (!componentsFit(p)) report('mode_components_mismatch', 'components');
  const weights = p.components.map(c => c.weight);
  // Somme pondérée : les poids font l'échelle ; deux programmes : des moyennes sur la même échelle
  const fits =
    formula === 'weightedSum'
      ? same(sum(weights), combinedScaleMax)
      : weights.every(w => same(w, combinedScaleMax));
  if (!fits) report('components_scale_mismatch', 'combination');
}

function checkUnitsAndJury(p: RulesProfile, report: Report): void {
  if (p.units.kind === 'fixedCells') {
    for (const c of p.units.cells)
      if (!count(c.passCount) || !positive(c.points)) report('number_invalid', c.id);
  } else {
    const { classes, minPhrases, maxPhrases } = p.units;
    if (classes.length === 0) report('number_invalid', 'units');
    for (const c of classes) if (!positive(c.coefficient)) report('number_invalid', c.id);
    if (minPhrases !== null && maxPhrases !== null && minPhrases > maxPhrases)
      report('range_invalid', 'units');
  }
  for (const size of [p.jury.regional, p.jury.national]) {
    if (!size) continue;
    if (!count(size.min) || !count(size.max)) report('number_invalid', 'jury');
    if (size.min > size.max) report('range_invalid', 'jury');
  }
  if (p.jury.extremesRemovalAllowed && !(p.jury.minJudgesForExtremes >= 3))
    report('number_invalid', 'jury');
}

function checkSanctions(p: RulesProfile, report: Report): void {
  for (const x of [...p.fixedPenalties, ...p.bonuses])
    if (!positive(x.points) || (x.maxCount !== null && !count(x.maxCount)))
      report('number_invalid', x.id);
  for (const f of p.formulaPenalties)
    if (!positive(f.pointsPerStep) || !positive(f.step)) report('number_invalid', f.id);
  for (const card of p.cards) {
    const effect = card.effect;
    if (effect.kind === 'points' && !positive(effect.points)) report('number_invalid', card.id);
    if (effect.kind === 'elimination' && card.color !== 'black')
      report('elimination_not_black', card.id);
    if (effect.kind !== 'formula') continue;
    const f = p.formulaPenalties.find(x => x.id === effect.formulaPenaltyId);
    if (!f || f.color !== card.color || f.appliesTo !== card.appliesTo)
      report('formula_reference_invalid', card.id);
  }
}

function checkTieBreak(p: RulesProfile, report: Report): void {
  const jury = p.tieBreak.map(t => t.kind).indexOf('juryDecision');
  if (jury === -1 || jury !== p.tieBreak.length - 1) report('tie_break_jury_not_last', 'tieBreak');
  for (const t of p.tieBreak)
    if (t.kind === 'componentScore' && !p.components.some(c => c.id === t.componentId))
      report('tie_break_component_unknown', t.componentId);
}

/** Ce qu'une copie peut faire et pas un officiel (docs/adr/0087, 0090 § 4). */
function checkBuiltin(p: RulesProfile, report: Report): void {
  if (!p.builtin) return;
  if (p.bonuses.length > 0) report('builtin_bonus', 'bonuses');
  if (p.units.kind === 'declaredPhrases' && p.units.missedPhrase === 'excludeFromMean')
    report('builtin_exclude_from_mean', 'units');
  if (p.mode === 'choreo') {
    const ok = p.components.every(
      c =>
        c.kind !== 'additiveGrid' ||
        (c.weight === 10 && c.criteria.length === 5 && c.criteria.every(x => x.max === 10))
    );
    if (!ok) report('builtin_criteria_mismatch', 'components');
  }
  if (p.mode === 'classical') {
    const catalog = [...p.fixedPenalties, ...p.formulaPenalties, ...p.cards];
    if (catalog.length > 0 || !p.allowOtherReason) report('builtin_classical_catalog', 'cards');
  }
}

/** Tous les écarts du document ; vide : règlement valide. */
export function checkRulesProfile(p: RulesProfile): RulesIssue[] {
  const issues: RulesIssue[] = [];
  const report: Report = (code, at) => issues.push({ code, at });
  checkIds(p, report);
  if (p.categories.length === 0) report('number_invalid', 'categories');
  p.categories.forEach(c => checkCategory(p, c, report));
  p.components.forEach(c => checkComponent(p, c, report));
  checkCombination(p, report);
  checkUnitsAndJury(p, report);
  checkSanctions(p, report);
  checkTieBreak(p, report);
  checkBuiltin(p, report);
  return issues;
}

export class RulesProfileError extends Error {
  constructor(readonly issues: readonly RulesIssue[]) {
    super(issues.map(i => `${i.code}:${i.at}`).join(', '));
  }
}

export function assertRulesProfile(p: RulesProfile): void {
  const issues = checkRulesProfile(p);
  if (issues.length > 0) throw new RulesProfileError(issues);
}
