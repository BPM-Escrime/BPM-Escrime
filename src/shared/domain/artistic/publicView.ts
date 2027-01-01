/**
 * BPM - Escrime - Vue publique d'une épreuve artistique (docs/adr/0093, 0087, 0091).
 * Pur : titre, prestation en cours, prochaine prestation et résultats publiés. Jamais un bulletin,
 * un nom de juge, un signalement, un carton non tranché ni une note non publiée ou provisoire.
 * Licensed under GPL-3.0
 */

import type { ArtisticState } from './artisticState';
import { resultsReportOf } from './resultsReport';

export interface PublicPerformance {
  readonly performanceId: string;
  readonly order: number;
  readonly title: string;
  readonly fencerIds: readonly string[];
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
}

/** « En cours » : appelée, prête, en cours ou interrompue ; première par ordre de passage. */
const ON_FLOOR = new Set(['called', 'ready', 'running', 'interrupted']);

/** Prestation sur la piste (« en cours » au sens de l'ADR-0093), null sinon. */
export const currentPerformanceOf = <T extends { order: number; status: string }>(
  performances: readonly T[]
): T | null =>
  [...performances].sort((a, b) => a.order - b.order).find(p => ON_FLOOR.has(p.status)) ?? null;

const pick = (p: {
  performanceId: string;
  order: number;
  title: string;
  fencerIds: readonly string[];
}): PublicPerformance => ({
  performanceId: p.performanceId,
  order: p.order,
  title: p.title,
  fencerIds: [...p.fencerIds],
});

export function publicViewOf(state: ArtisticState): PublicArtisticView {
  const byOrder = [...state.performances].sort((a, b) => a.order - b.order);
  const current = currentPerformanceOf(byOrder);
  const next = byOrder.find(p => p.status === 'planned') ?? null;
  const report = resultsReportOf(state, 'published');
  // Un rang définitif compte aussi les prestations provisoires : tant qu'il en existe une, aucun rang
  const anyProvisional = report.rows.some(r => r.provisional);
  return {
    current: current ? pick(current) : null,
    next: next ? pick(next) : null,
    results: report.rows.map(r => ({
      ...pick(r),
      rank: anyProvisional ? null : r.rank,
      final: r.provisional ? null : r.final,
      provisional: r.provisional,
    })),
  };
}
