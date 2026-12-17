/**
 * BPM - Escrime - Classement et départage (docs/adr/0087). Laser : NFP, sans pénalité, N1, N2, jury.
 * Classique : note finale, sans pénalité, meilleure note technique, jury.
 * Licensed under GPL-3.0
 */

import type { ArtisticProfile, RankedPerformance, TieReason } from './artistic.types';

export interface RankingInput {
  readonly id: string;
  readonly final: number | null;
  readonly penalty: number;
  readonly n1: number | null;
  readonly n2: number | null;
}

const EPS = 1e-9;
const same = (a: number, b: number) => Math.abs(a - b) < EPS;

/** Compare deux performances ; `reason` = motif du départage, absent si tout est égal. */
function compare(
  profile: ArtisticProfile,
  a: RankingInput,
  b: RankingInput
): { order: number; reason?: TieReason } {
  const fa = a.final as number;
  const fb = b.final as number;
  if (!same(fa, fb)) return { order: fb - fa };
  const hasNoPenalty = (a.penalty === 0) !== (b.penalty === 0);
  const marks: Partial<Record<TieReason, [number | null, number | null]>> = {
    n1: [a.n1, b.n1],
    n2: [a.n2, b.n2],
    technical: [a.n1, b.n1],
  };
  const keys = profile.tieBreakers.flatMap(r => {
    if (r === 'no_penalty')
      return hasNoPenalty
        ? [[r, a.penalty === 0 ? 1 : 0, a.penalty === 0 ? 0 : 1] as [TieReason, number, number]]
        : [];
    const m = marks[r];
    return m ? [[r, m[0], m[1]] as [TieReason, number | null, number | null]] : [];
  });
  for (const [reason, x, y] of keys) {
    if (x !== null && y !== null && !same(x, y)) return { order: y - x, reason };
  }
  return { order: 0 };
}

/** Les performances sans note finale (incomplètes, éliminées) ne sont pas classées. */
export function rankPerformances(
  profile: ArtisticProfile,
  items: readonly RankingInput[]
): RankedPerformance[] {
  const ranked = items.filter(i => i.final !== null);
  const sorted = [...ranked].sort((a, b) => compare(profile, a, b).order);
  const out: RankedPerformance[] = [];
  sorted.forEach((item, i) => {
    const prev = i > 0 ? sorted[i - 1] : undefined;
    const cmp = prev ? compare(profile, prev, item) : { order: 0 };
    const tied = prev !== undefined && cmp.order === 0;
    const rank = tied ? out[i - 1].rank : i + 1;
    const next = sorted[i + 1];
    const tiedNext = next !== undefined && compare(profile, item, next).order === 0;
    out.push({
      id: item.id,
      rank,
      final: item.final as number,
      tieReason: prev && !tied ? cmp.reason : undefined,
      juryRequired: tied || tiedNext,
    });
  });
  return out;
}
