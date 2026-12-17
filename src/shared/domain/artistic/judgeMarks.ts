/**
 * BPM - Escrime - Notes d'un juge : phrases pondérées, critères artistiques (docs/adr/0087).
 * Licensed under GPL-3.0
 */

import type { ArtisticProfile, Mark, PhraseDifficulty, PhraseMark } from './artistic.types';
import { isValidMark, mean } from './scoreMath';

export interface MarksResult {
  readonly value: number | null;
  readonly missing: readonly string[];
}

function checkMark(mark: Mark, max: number, label: string, missing: string[]): number | null {
  if (mark === null || mark === undefined) {
    missing.push(label);
    return null;
  }
  if (!isValidMark(mark, max)) {
    missing.push(`invalid:${label}`);
    return null;
  }
  return mark;
}

/** Laser : N1 = moyenne des notes de phrases pondérées (zéro explicite compté, aucune limite de phrases). */
export function weightedPhrasesMean(
  profile: ArtisticProfile,
  phrases: readonly PhraseMark[]
): MarksResult {
  const missing: string[] = [];
  const weighted: number[] = [];
  for (const p of phrases) {
    const m = checkMark(p.mark, profile.phraseMax, `phrase:${p.phraseId}`, missing);
    if (m !== null) weighted.push(m * profile.difficultyCoefficients[p.difficulty]);
  }
  if (phrases.length === 0) missing.push('phrases');
  return { value: missing.length === 0 ? mean(weighted) : null, missing };
}

/**
 * Classique : moyenne des notes par niveau de difficulté, puis coefficient, puis moyenne des niveaux
 * présents (règle `level_aggregation` non confirmée : résultat provisoire).
 */
export function levelAggregatedMean(
  profile: ArtisticProfile,
  phrases: readonly PhraseMark[]
): MarksResult {
  const missing: string[] = [];
  const byLevel = new Map<PhraseDifficulty, number[]>();
  for (const p of phrases) {
    const m = checkMark(p.mark, profile.phraseMax, `phrase:${p.phraseId}`, missing);
    if (m === null) continue;
    byLevel.set(p.difficulty, [...(byLevel.get(p.difficulty) ?? []), m]);
  }
  if (phrases.length === 0) missing.push('phrases');
  if (missing.length > 0) return { value: null, missing };
  const levels = [...byLevel.entries()].map(
    ([d, marks]) => (mean(marks) ?? 0) * profile.difficultyCoefficients[d]
  );
  return { value: mean(levels), missing };
}

/** Critères artistiques : tous requis ; N2 = moyenne (jamais la somme). */
export function criteriaMean(
  profile: ArtisticProfile,
  criteria: Readonly<Record<string, Mark>>
): MarksResult {
  const missing: string[] = [];
  const values: number[] = [];
  for (const key of profile.artisticCriteria) {
    const m = checkMark(
      criteria[key] ?? null,
      profile.artisticCriterionMax,
      `criterion:${key}`,
      missing
    );
    if (m !== null) values.push(m);
  }
  return { value: missing.length === 0 ? mean(values) : null, missing };
}
