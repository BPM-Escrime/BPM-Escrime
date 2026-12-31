/**
 * BPM - Escrime - Sanctions, bonus et durées d'un règlement (docs/adr/0125 § 1, 0090 § 4). Le
 * montant vient du catalogue du règlement ; une proposition de chronométrage n'est pas une
 * décision (docs/adr/0088).
 * Licensed under GPL-3.0
 */

import type { ArtisticProgram } from '../artisticState';
import { OTHER_REASON } from '../incidents';
import { isTimingDecision } from '../timing';
import type {
  RulesAppliesTo,
  RulesFormulaPenalty,
  RulesProfile,
  RulesSanction,
} from './rulesProfile.types';

export type RulesSanctionIssue =
  'reason_unknown' | 'points_required' | 'measure_required' | 'bonus_unknown';

export class RulesSanctionError extends Error {
  constructor(
    readonly issue: RulesSanctionIssue,
    readonly reason: string
  ) {
    super(`${issue}:${reason}`);
  }
}

export interface RulesDeductionLine {
  readonly decisionId: string;
  readonly reason: string;
  readonly points: number;
  readonly eliminated: boolean;
  readonly appliesTo: RulesAppliesTo;
  /** Montant tiré d'un écart de chronométrage. */
  readonly timed: boolean;
}

const isAmount = (n: number | undefined): n is number =>
  n !== undefined && Number.isFinite(n) && n >= 0;

/** Points par tranche entamée ; la tolérance absorbe les écarts de virgule flottante. */
const startedSteps = (measure: number, step: number) =>
  Math.max(0, Math.ceil(measure / step - 1e-9));

function lineOf(profile: RulesProfile, s: RulesSanction): RulesDeductionLine {
  const { reason, decisionId } = s;
  const line = (appliesTo: RulesAppliesTo, points: number, eliminated = false, timed = false) => ({
    decisionId,
    reason,
    points,
    eliminated,
    appliesTo,
    timed: timed || isTimingDecision(decisionId),
  });
  if (reason === OTHER_REASON && profile.allowOtherReason) {
    // Points exigés même pour une élimination, comme `rulingPenaltyOf` (docs/adr/0090 § 4).
    if (!isAmount(s.points)) throw new RulesSanctionError('points_required', reason);
    return line('final', s.points, s.eliminated === true);
  }
  const fixed = profile.fixedPenalties.find(x => x.id === reason);
  if (fixed) return line(fixed.appliesTo, fixed.points);
  const card = profile.cards.find(x => x.id === reason && x.enabled);
  if (card?.effect.kind === 'elimination') return line(card.appliesTo, 0, true);
  if (card?.effect.kind === 'points') return line(card.appliesTo, card.effect.points);
  const formulaId = card?.effect.kind === 'formula' ? card.effect.formulaPenaltyId : reason;
  const formula = profile.formulaPenalties.find(x => x.id === formulaId);
  if (!formula) throw new RulesSanctionError('reason_unknown', reason);
  if (!isAmount(s.measure)) throw new RulesSanctionError('measure_required', reason);
  const points = formula.pointsPerStep * startedSteps(s.measure, formula.step);
  return line(formula.appliesTo, points, false, true);
}

/**
 * Détail des déductions. Une nouvelle décision de même identifiant remplace la précédente ; au-delà
 * du maximum d'occurrences d'une pénalité fixe, la ligne reste, à zéro point.
 */
export function rulesDeductionsOf(
  profile: RulesProfile,
  sanctions: readonly RulesSanction[]
): RulesDeductionLine[] {
  const latest = [...new Map(sanctions.map(s => [s.decisionId, s])).values()];
  const seen = new Map<string, number>();
  return latest.map(s => {
    const line = lineOf(profile, s);
    const max = profile.fixedPenalties.find(x => x.id === s.reason)?.maxCount ?? null;
    const rank = (seen.get(s.reason) ?? 0) + 1;
    seen.set(s.reason, rank);
    return max !== null && rank > max ? { ...line, points: 0 } : line;
  });
}

/** Bonus accordés (identifiants, un par occurrence), dans la limite du règlement. */
export function rulesBonusOf(profile: RulesProfile, granted: readonly string[]): number {
  for (const id of granted)
    if (!profile.bonuses.some(b => b.id === id)) throw new RulesSanctionError('bonus_unknown', id);
  return profile.bonuses.reduce((total, b) => {
    const times = granted.filter(id => id === b.id).length;
    return total + b.points * Math.min(times, b.maxCount ?? Infinity);
  }, 0);
}

export interface RulesTimingProposal {
  readonly decisionId: string;
  readonly reason: string;
  readonly measure: number;
  readonly points: number;
}

interface MeasuredTimes {
  readonly durationMs: number;
  readonly oppositionMs: number;
}

/** Écarts au règlement (ms, ou part de la durée) ; zéro ou moins : dans les bornes. */
export function rulesTimingGapsOf(
  profile: RulesProfile,
  categoryId: string,
  program: ArtisticProgram,
  { durationMs, oppositionMs }: MeasuredTimes
): Readonly<Record<RulesFormulaPenalty['measure'], number>> | null {
  const category = profile.categories.find(c => c.id === categoryId);
  const timing = category?.timings.find(t => t.program === program);
  if (!category || !timing) return null;
  return {
    overDuration: timing.maxMs === null ? 0 : durationMs - timing.maxMs,
    underDuration: timing.minMs === null ? 0 : timing.minMs - durationMs,
    missingOpposition:
      category.opposition === null || durationMs <= 0
        ? 0
        : category.opposition.ratio - oppositionMs / durationMs,
  };
}

/** Écart réel : la tolérance absorbe la virgule flottante. */
export const isTimingGap = (gap: number): boolean => gap > 1e-9;

/** Écarts aux durées et à l'opposition du règlement : propositions, sans effet sur la note. */
export function rulesTimingProposalsOf(
  profile: RulesProfile,
  categoryId: string,
  program: ArtisticProgram,
  measured: MeasuredTimes
): RulesTimingProposal[] {
  const gaps = rulesTimingGapsOf(profile, categoryId, program, measured);
  if (!gaps) return [];
  return profile.formulaPenalties
    .filter(f => isTimingGap(gaps[f.measure]))
    .map(f => ({
      // un identifiant par programme : sinon le second remplacerait le premier
      decisionId: program === 'single' ? `time:${f.id}` : `time:${f.id}:${program}`,
      reason: f.id,
      measure: gaps[f.measure],
      points: f.pointsPerStep * startedSteps(gaps[f.measure], f.step),
    }));
}
