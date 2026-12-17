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
  /** null : résultat provisoire (règle non confirmée) ou non classé : aucune note publique */
  readonly rank: number | null;
  readonly final: number | null;
}

export interface PublicArtisticView {
  readonly profileId: string | null;
  readonly current: PublicPerformance | null;
  readonly next: PublicPerformance | null;
  readonly results: readonly PublicResult[];
}

/** « En cours » : appelée, prête, en cours ou interrompue ; première par ordre de passage. */
const ON_FLOOR = new Set(['called', 'ready', 'running', 'interrupted']);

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
  const current = byOrder.find(p => ON_FLOOR.has(p.status)) ?? null;
  const next = byOrder.find(p => p.status === 'planned') ?? null;
  const report = resultsReportOf(state, 'published');
  return {
    profileId: state.profile?.profileId ?? null,
    current: current ? pick(current) : null,
    next: next ? pick(next) : null,
    results: report.rows.map(r => ({
      ...pick(r),
      rank: r.provisional ? null : r.rank,
      final: r.provisional ? null : r.final,
    })),
  };
}
