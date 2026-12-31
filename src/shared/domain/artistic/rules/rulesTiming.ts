/**
 * BPM - Escrime - Chronométrage d'une prestation à règlement générique (docs/adr/0125 § 1, 0088) :
 * bornes, écarts et propositions tirés du règlement de l'épreuve. Une proposition n'est pas une
 * décision. L'heure est un paramètre.
 * Licensed under GPL-3.0
 */

import {
  measuredSheetOf,
  type TimeEntry,
  type TimekeeperSheet,
  type TimeMark,
  type TimingViolation,
} from '../timing';
import { isTimingGap, rulesTimingGapsOf, rulesTimingProposalsOf } from './rulesSanctions';
import type { RulesFormulaPenalty, RulesProfile } from './rulesProfile.types';

export interface TimingLimits {
  /** `null` : aucune borne. */
  readonly minMs: number | null;
  readonly maxMs: number | null;
  readonly oppositionRatio: number | null;
  readonly minFighters: number;
}

const PROGRAM = 'single';
const VIOLATION = {
  overDuration: 'duration_long',
  underDuration: 'duration_short',
  missingOpposition: 'opposition_low',
} as const satisfies Record<RulesFormulaPenalty['measure'], TimingViolation['kind']>;

/** Bornes de la catégorie ; `null` : règlement ou catégorie sans chronométrage. */
export function rulesTimingLimitsOf(rules: RulesProfile, categoryId: string): TimingLimits | null {
  const category = rules.categories.find(c => c.id === categoryId);
  const timing = category?.timings.find(t => t.program === PROGRAM);
  if (!category || !timing) return null;
  return {
    minMs: timing.minMs,
    maxMs: timing.maxMs,
    oppositionRatio: category.opposition?.ratio ?? null,
    // Sans opposition exigée, tout échange relevé compte, à titre d'information
    minFighters: category.opposition?.minFighters ?? 1,
  };
}

/**
 * Relevé d'un chronométreur contrôlé par le règlement. L'identifiant d'une proposition ne porte pas
 * le chronométreur : décider l'écart d'un second relevé remplace la décision, sans s'y ajouter.
 */
export function rulesSheetOf(
  rules: RulesProfile,
  categoryId: string,
  timekeeperId: string,
  marks: readonly TimeMark[],
  now: number,
  entry?: TimeEntry
): TimekeeperSheet {
  const category = rules.categories.find(c => c.id === categoryId);
  const measured = measuredSheetOf(
    timekeeperId,
    marks,
    {
      breathingMs: category?.opposition?.breathingMs ?? 0,
      minFighters: category?.opposition?.minFighters ?? 1,
    },
    now,
    entry
  );
  if (measured.state !== 'ended' || measured.durationMs === null) {
    return { ...measured, violations: [], proposals: [] };
  }
  const times = { durationMs: measured.durationMs, oppositionMs: measured.oppositionMs };
  const gaps = rulesTimingGapsOf(rules, categoryId, PROGRAM, times);
  const violations = (Object.keys(VIOLATION) as (keyof typeof VIOLATION)[])
    .filter(measure => gaps && isTimingGap(gaps[measure]))
    .map((measure): TimingViolation => {
      const gap = gaps![measure];
      return measure === 'missingOpposition'
        ? { kind: VIOLATION[measure], missingRatio: gap }
        : { kind: VIOLATION[measure], deviationMs: gap };
    });
  const kindOf = (reason: string) =>
    VIOLATION[rules.formulaPenalties.find(f => f.id === reason)!.measure];
  return {
    ...measured,
    violations,
    proposals: rulesTimingProposalsOf(rules, categoryId, PROGRAM, times).map(p => ({
      decisionId: p.decisionId,
      points: p.points,
      violation: kindOf(p.reason),
      measure: p.measure,
    })),
  };
}

/** Motif d'une proposition du règlement, d'après son identifiant ; absent : inconnu. */
export const formulaReasonOf = (rules: RulesProfile, decisionId: string): string | undefined =>
  rules.formulaPenalties.find(f => decisionId === `time:${f.id}`)?.id;
