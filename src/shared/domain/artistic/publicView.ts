/**
 * BPM - Escrime - Vue publique d'une épreuve artistique (docs/adr/0093, 0087, 0091, 0128).
 * Pur : titre, prestation en cours, prochaine prestation, résultats publiés et dernière note. Jamais un bulletin,
 * un nom de juge, un signalement, un carton non tranché ni une note non publiée ou provisoire.
 * Licensed under GPL-3.0
 */

import type { PerformanceCategory } from './artistic.types';
import type { ArtisticState } from './artisticState';
import { maxScoreOf } from './maxScore';
import { currentPerformanceOf, inPassageOrder } from './passages';
import { resultsReportOf } from './resultsReport';

export interface PublicPerformance {
  readonly performanceId: string;
  readonly order: number;
  readonly title: string;
  readonly fencerIds: readonly string[];
  /** null : règlement sans catégorie */
  readonly category: PerformanceCategory | null;
}

export interface PublicResult extends PublicPerformance {
  /** null : aucun rang public tant qu'une prestation publiée a un résultat provisoire, ou non classée */
  readonly rank: number | null;
  /** null : résultat provisoire (règle non confirmée) ou non classé : aucune note publique */
  readonly final: number | null;
  /** Le public voit « provisoire » à la place de la note (ADR-0087) */
  readonly provisional: boolean;
}

export interface PublicArtisticView {
  readonly current: PublicPerformance | null;
  readonly next: PublicPerformance | null;
  readonly results: readonly PublicResult[];
  /** Dernière prestation publiée, jusqu'au prochain départ : sa ligne de `results` */
  readonly revealed: PublicResult | null;
  /** Note maximale du règlement ; null : le règlement n'en fixe pas */
  readonly max: number | null;
}

const pick = (p: PublicPerformance): PublicPerformance => ({
  performanceId: p.performanceId,
  order: p.order,
  title: p.title,
  fencerIds: [...p.fencerIds],
  category: p.category,
});

export function publicViewOf(state: ArtisticState): PublicArtisticView {
  // À deux programmes, c'est le passage qui est en cours ou suivant (docs/adr/0127 § 6)
  const current = currentPerformanceOf(state.performances);
  const next = inPassageOrder(state.performances).find(p => p.status === 'planned') ?? null;
  const report = resultsReportOf(state, 'published');
  // Un rang définitif compte aussi les prestations provisoires : tant qu'il en existe une, aucun rang
  const anyProvisional = report.rows.some(r => r.provisional);
  const categories = new Map(state.performances.map(p => [p.performanceId, p.category]));
  // Sans rang public, l'ordre des lignes ne le dit pas non plus : ordre de passage, et à numéro égal
  // l'ordre de la liste (docs/adr/0127 § 5), jamais celui du classement
  const listed = state.performances.map(p => p.performanceId);
  const rows = anyProvisional
    ? [...report.rows].sort(
        (a, b) =>
          a.order - b.order || listed.indexOf(a.performanceId) - listed.indexOf(b.performanceId)
      )
    : report.rows;
  const results = rows.map(r => ({
    ...pick({ ...r, category: categories.get(r.performanceId) ?? null }),
    rank: anyProvisional ? null : r.rank,
    final: r.provisional ? null : r.final,
    provisional: r.provisional,
  }));
  return {
    current: current ? pick(current) : null,
    next: next ? pick(next) : null,
    results,
    revealed: results.find(r => r.performanceId === state.revealedId) ?? null,
    max: maxScoreOf(state.profile),
  };
}
