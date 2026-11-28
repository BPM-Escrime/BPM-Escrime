/**
 * BPM - Escrime - Critères de classement après les poules (bouton ⓘ, #2363)
 * Source unique : les comparateurs de cette liste sont ceux qui trient
 * calculateOverallRanking et calculateOverallRankingQuest (poolRanking.ts).
 * L'interface n'affiche que les identifiants renvoyés ici, jamais une liste en dur.
 * Règles pures (docs/adr/0002). Licensed under GPL-3.0
 */
import type { PoolRanking } from '../../types';
import { compareQuestVictories, getQuestPerMatch } from './questPoints';

export type RankingCriterionId =
  'victory_ratio' | 'quest_per_match' | 'index' | 'touches_scored' | 'quest_victories';

export interface RankingCriterion {
  id: RankingCriterionId;
  /** Négatif si `a` passe avant `b`, positif si `b` passe avant `a`, 0 si égalité */
  compare: (a: PoolRanking, b: PoolRanking) => number;
}

/** Épée, fleuret, sabre : V/M, indice (TD − TR), touches données. Égalité = ex aequo. */
export const STANDARD_OVERALL_CRITERIA: readonly RankingCriterion[] = [
  { id: 'victory_ratio', compare: (a, b) => b.ratio - a.ratio },
  { id: 'index', compare: (a, b) => b.index - a.index },
  { id: 'touches_scored', compare: (a, b) => b.touchesScored - a.touchesScored },
];

/** Sabre Laser : V/M, points Quest/match, indice, victoires par cotation (V4 → V1). */
export const QUEST_OVERALL_CRITERIA: readonly RankingCriterion[] = [
  { id: 'victory_ratio', compare: (a, b) => b.ratio - a.ratio },
  { id: 'quest_per_match', compare: (a, b) => getQuestPerMatch(b) - getQuestPerMatch(a) },
  { id: 'index', compare: (a, b) => b.index - a.index },
  { id: 'quest_victories', compare: compareQuestVictories },
];

/** Comparateur lexicographique : le premier critère non nul décide. */
export function compareByCriteria(
  criteria: readonly RankingCriterion[]
): (a: PoolRanking, b: PoolRanking) => number {
  return (a, b) => {
    for (const criterion of criteria) {
      const diff = criterion.compare(a, b);
      if (diff !== 0) return diff;
    }
    return 0;
  };
}

/** Identifiants, dans l'ordre d'application, du classement général de l'arme demandée. */
export function rankingCriteriaFor(quest: boolean): readonly RankingCriterionId[] {
  return (quest ? QUEST_OVERALL_CRITERIA : STANDARD_OVERALL_CRITERIA).map(c => c.id);
}
