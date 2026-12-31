/**
 * BPM - Escrime - Classement d'un `RulesProfile` : note finale, puis cascade du règlement ;
 * l'égalité restante revient au jury (docs/adr/0125 § 1).
 * Licensed under GPL-3.0
 */

import type { RulesProfile, RulesTieBreak } from './rulesProfile.types';
import type { RulesPerformanceScore } from './rulesScore';

export interface RulesRankingInput {
  readonly id: string;
  readonly score: Pick<RulesPerformanceScore, 'final' | 'penalty' | 'components'>;
}

export interface RulesRankedPerformance {
  readonly id: string;
  readonly rank: number;
  readonly final: number;
  /** Critère qui l'a séparée de la performance précédente, à note finale égale. */
  readonly tieBreak?: RulesTieBreak;
  readonly juryRequired: boolean;
}

/** Valeur d'un critère : la plus haute passe devant ; `null` : ne départage pas. */
function valueOf(criterion: RulesTieBreak, { score }: RulesRankingInput): number | null {
  switch (criterion.kind) {
    case 'noPenalty':
      return score.penalty === 0 ? 1 : 0;
    case 'lowestPenaltyPoints':
      return -score.penalty;
    case 'componentScore':
      return score.components[criterion.componentId] ?? null;
    case 'juryDecision':
      return null;
  }
}

const differ = (a: number, b: number) => Math.abs(a - b) >= 1e-9;

function compare(
  profile: RulesProfile,
  a: RulesRankingInput,
  b: RulesRankingInput
): { order: number; tieBreak?: RulesTieBreak } {
  const finals = [a.score.final ?? 0, b.score.final ?? 0];
  if (differ(finals[0], finals[1])) return { order: finals[1] - finals[0] };
  for (const tieBreak of profile.tieBreak) {
    const x = valueOf(tieBreak, a);
    const y = valueOf(tieBreak, b);
    if (x !== null && y !== null && differ(x, y)) return { order: y - x, tieBreak };
  }
  return { order: 0 };
}

/** Les prestations sans note finale (incomplètes, éliminées) ne sont pas classées. */
export function rankRulesPerformances(
  profile: RulesProfile,
  items: readonly RulesRankingInput[]
): RulesRankedPerformance[] {
  const sorted = items
    .filter(i => i.score.final !== null)
    .sort((a, b) => compare(profile, a, b).order);
  const gaps = sorted.map((item, i) => (i > 0 ? compare(profile, sorted[i - 1], item) : null));
  let rank = 1;
  return sorted.map((item, i) => {
    const tied = gaps[i]?.order === 0;
    if (!tied) rank = i + 1;
    return {
      id: item.id,
      rank,
      final: item.score.final as number,
      tieBreak: gaps[i]?.tieBreak,
      juryRequired: tied || gaps[i + 1]?.order === 0,
    };
  });
}
