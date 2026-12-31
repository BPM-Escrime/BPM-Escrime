/**
 * BPM - Escrime - Note d'un juge par composante d'un règlement (docs/adr/0125 § 1). Sans arrondi ;
 * une saisie absente rend la composante incomplète, jamais nulle (docs/adr/0087).
 * Licensed under GPL-3.0
 */

import { NOT_ASSESSED } from '../artistic.types';
import type { MarksResult } from '../judgeMarks';
import { fitsStep, isValidMark, mean } from '../scoreMath';
import { rawMaxOf } from './rulesInvariants';
import type {
  AdditiveGridComponent,
  PerUnitGridComponent,
  RulesBallot,
  RulesComponent,
  RulesCriterion,
  RulesMarks,
  RulesProfile,
  SubtractiveComponent,
} from './rulesProfile.types';

function fitsInput(value: number, criterion: RulesCriterion): boolean {
  const input = criterion.input;
  switch (input.kind) {
    case 'free':
      return true;
    case 'integer':
      return Number.isInteger(value);
    case 'step':
      return fitsStep(value, input.step);
    case 'levels':
      return input.levels.some(l => l.points === value);
  }
}

/** Somme des critères ; chaque critère absent ou hors barème est ajouté à `missing`. */
function sumCriteria(
  criteria: readonly RulesCriterion[],
  marks: RulesMarks | undefined,
  at: string,
  missing: string[]
): number {
  let total = 0;
  for (const c of criteria) {
    const mark = marks?.[c.id] ?? null;
    const label = `${at}:${c.id}`;
    if (mark === null) missing.push(label);
    else if (!isValidMark(mark, c.max) || !fitsInput(mark, c)) missing.push(`invalid:${label}`);
    else total += mark;
  }
  return total;
}

/** Note brute d'une phrase : somme de ses critères ; `null` si l'un manque ou sort du barème. */
export function rawPhraseMark(
  criteria: readonly RulesCriterion[],
  marks: RulesMarks | undefined
): number | null {
  const missing: string[] = [];
  const total = sumCriteria(criteria, marks, '', missing);
  return missing.length === 0 ? total : null;
}

function scorePhrases(
  profile: RulesProfile,
  component: PerUnitGridComponent,
  ballot: RulesBallot,
  missing: string[]
): number {
  if (profile.units.kind !== 'declaredPhrases') return 0;
  const { classes, missedPhrase, aggregation } = profile.units;
  const byClass = new Map<string, number[]>();
  const weighted: number[] = [];
  for (const phrase of ballot.phrases ?? []) {
    const cls = classes.find(c => c.id === phrase.classId);
    if (!cls) {
      missing.push(`invalid:phrase:${phrase.phraseId}`);
      continue;
    }
    if (phrase.missing && missedPhrase === 'excludeFromMean') continue;
    const raw = phrase.missing
      ? 0
      : sumCriteria(component.criteria, phrase.marks, `phrase:${phrase.phraseId}`, missing);
    weighted.push(raw * cls.coefficient);
    byClass.set(cls.id, [...(byClass.get(cls.id) ?? []), raw * cls.coefficient]);
  }
  if (weighted.length === 0) missing.push('phrases');
  const average =
    aggregation === 'levelAggregatedMean'
      ? mean([...byClass.values()].map(xs => mean(xs) ?? 0))
      : mean(weighted);
  return ((average ?? 0) * component.weight) / rawMaxOf(component.criteria);
}

/** Points et maximum des connexions déclarées ; « non évalué » ne compte ni en points ni en maximum. */
function scoreConnections(
  { connection }: AdditiveGridComponent,
  ballot: RulesBallot,
  missing: string[]
): { points: number; max: number } {
  let points = 0;
  let max = 0;
  if (!connection) return { points, max };
  const best = Math.max(...connection.levels.map(l => l.points));
  for (const [cellId, mark] of Object.entries(ballot.connections ?? {})) {
    if (mark === NOT_ASSESSED && connection.notAssessed) continue;
    const label = `connection:${cellId}`;
    if (mark === null) missing.push(label);
    else if (!connection.levels.some(l => l.points === mark)) missing.push(`invalid:${label}`);
    else {
      points += mark as number;
      max += best;
    }
  }
  return { points, max };
}

function scoreGrid(
  profile: RulesProfile,
  component: AdditiveGridComponent,
  ballot: RulesBallot,
  missing: string[]
): number {
  const { criteria, weight } = component;
  let raw: number;
  let max = rawMaxOf(criteria);
  if (component.per === 'cell') {
    const cells = profile.units.kind === 'fixedCells' ? profile.units.cells : [];
    const marks = ballot.cellCriteria?.[component.id];
    raw = cells.reduce(
      (total, cell) => total + sumCriteria(criteria, marks?.[cell.id], `cell:${cell.id}`, missing),
      0
    );
    max *= cells.length;
    const connection = scoreConnections(component, ballot, missing);
    raw += connection.points;
    max += connection.max;
  } else {
    raw = sumCriteria(criteria, ballot.criteria?.[component.id], 'criterion', missing);
  }
  return component.normalization === 'scaleToWeight' ? (raw * weight) / max : raw;
}

function scoreCells(
  profile: RulesProfile,
  component: SubtractiveComponent,
  ballot: RulesBallot,
  missing: string[]
): number {
  const cells = profile.units.kind === 'fixedCells' ? profile.units.cells : [];
  const repeats = component.maxRepeatsPerPass ?? Infinity;
  let total = 0;
  for (const cell of cells) {
    const passes = ballot.passes?.[cell.id] ?? [];
    if (passes.length > cell.passCount) missing.push(`invalid:cell:${cell.id}`);
    let points = 0;
    for (let i = 0; i < cell.passCount; i++) {
      const pass = passes[i] ?? null;
      const label = `pass:${cell.id}:${i + 1}`;
      if (pass === null) {
        missing.push(label);
        continue;
      }
      if (pass.missed) continue;
      points += cell.points / cell.passCount;
      for (const [id, times] of Object.entries(pass.faults ?? {})) {
        const fault = component.deductions.find(d => d.id === id);
        if (!fault || !Number.isInteger(times) || times < 0 || times > repeats)
          missing.push(`invalid:${label}:${id}`);
        else points -= fault.points * times;
      }
    }
    total += Math.max(0, points);
  }
  return total;
}

/** Note d'un juge pour une composante, sur le poids de celle-ci. */
export function scoreRulesComponent(
  profile: RulesProfile,
  component: RulesComponent,
  ballot: RulesBallot
): MarksResult {
  const missing: string[] = [];
  const value =
    component.kind === 'perUnitGrid'
      ? scorePhrases(profile, component, ballot, missing)
      : component.kind === 'additiveGrid'
        ? scoreGrid(profile, component, ballot, missing)
        : scoreCells(profile, component, ballot, missing);
  return { value: missing.length === 0 ? value : null, missing };
}
