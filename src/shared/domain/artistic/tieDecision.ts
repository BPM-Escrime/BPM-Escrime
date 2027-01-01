/**
 * BPM - Escrime - Départage par le jury (docs/adr/0127 § 12), règles pures. Types seuls importés :
 * l'écran s'en sert sans embarquer le moteur de notation.
 * Licensed under GPL-3.0
 */

import type { RankedPerformance } from './artistic.types';
import type { PerformanceStatus } from './performanceStatus';

/** Ordre voulu par le jury pour un groupe d'ex aequo : identifiants de prestation. */
export type TieDecision = readonly string[];

type Ranked = Pick<RankedPerformance, 'id' | 'rank' | 'juryRequired'> & {
  readonly tieReason?: string;
};

/** Une décision remplace toute décision qui partage une prestation. */
export function withTieDecision(
  decisions: readonly TieDecision[],
  decided: TieDecision
): TieDecision[] {
  return [...decisions.filter(d => !d.some(id => decided.includes(id))), decided];
}

/**
 * Groupes que la cascade du règlement laisse à égalité, dans l'ordre du classement ; un groupe déjà
 * tranché reste un groupe (motif `jury`) : le jury peut corriger son ordre.
 */
export function tieGroupsOf<T extends Ranked>(ranking: readonly T[]): T[][] {
  const groups: T[][] = [];
  ranking.forEach((r, i) => {
    const joined = i > 0 && (r.rank === ranking[i - 1].rank || r.tieReason === 'jury');
    if (joined) groups[groups.length - 1].push(r);
    else groups.push([r]);
  });
  return groups.filter(g => g.length > 1);
}

/** Le jury ne tranche qu'entre prestations validées, aucune publiée. */
export const isTieOpen = (statuses: readonly (PerformanceStatus | undefined)[]): boolean =>
  statuses.every(s => s === 'validated');

/** La liste est exactement un groupe d'ex aequo, chaque prestation une fois, toutes validées. */
export function isValidTieDecision(
  decided: TieDecision,
  ranking: readonly Ranked[],
  statusOf: (id: string) => PerformanceStatus | undefined
): boolean {
  const listed = new Set(decided);
  const group = tieGroupsOf(ranking).find(g => g.some(r => listed.has(r.id)));
  return (
    group !== undefined &&
    listed.size === decided.length &&
    group.length === listed.size &&
    group.every(r => listed.has(r.id)) &&
    isTieOpen(decided.map(statusOf))
  );
}

/**
 * Applique les décisions après la cascade du règlement : seulement si toutes les prestations encore
 * à égalité figurent dans la décision ; sinon elle est sans effet, sans erreur.
 */
export function applyTieDecisions(
  ranking: readonly RankedPerformance[],
  decisions: readonly TieDecision[]
): RankedPerformance[] {
  const out = [...ranking];
  for (const group of tieGroupsOf(ranking)) {
    const decided = decisions.find(d => group.every(r => d.includes(r.id)));
    if (!decided) continue;
    const start = ranking.indexOf(group[0]);
    [...group]
      .sort((a, b) => decided.indexOf(a.id) - decided.indexOf(b.id))
      .forEach((r, i) => {
        out[start + i] = {
          ...r,
          rank: start + i + 1,
          // La première garde le motif qui sépare le groupe de la prestation précédente
          tieReason: i === 0 ? group[0].tieReason : 'jury',
          juryRequired: false,
        };
      });
  }
  return out;
}
