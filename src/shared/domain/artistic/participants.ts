/**
 * BPM - Escrime - Création du jury et participants d'une épreuve artistique (docs/adr/0127 § 2, § 3),
 * règles pures.
 * Licensed under GPL-3.0
 */

// Import du seul module sans dépendance : l'écran et main.js n'embarquent pas le moteur de notation
import { hasLeft, nextOrderOf, type PerformanceStatus } from './performanceStatus';

/** Bornes du nombre de juges (contrat : composeArtisticJury). */
export const MAX_JUDGES = 20;

/** Président qui ne note pas : identifiant hors de la liste des juges. */
const SILENT_PRESIDENT_ID = 'P';

/** Jury `J1`…`Jn` ; le président est dans les juges seulement s'il note aussi. */
export function juryOfCount(
  count: number,
  presidentScores: boolean
): { judgeIds: string[]; presidentId: string } {
  const n = Math.min(MAX_JUDGES, Math.max(1, Math.trunc(count) || 1));
  const judgeIds = Array.from({ length: n }, (_, i) => `J${i + 1}`);
  return { judgeIds, presidentId: presidentScores ? judgeIds[0] : SILENT_PRESIDENT_ID };
}

/**
 * Président hors de la liste des juges : il ne note pas et ne compte pas dans le seuil, mais reçoit un
 * code (docs/adr/0127 § 8). null : pas de président, ou président qui note.
 */
export const silentPresidentOf = (
  jury: { judgeIds: readonly string[]; presidentId: string | null } | null | undefined
): string | null =>
  jury?.presidentId && !jury.judgeIds.includes(jury.presidentId) ? jury.presidentId : null;

export type FencerCountIssue = 'too_few' | 'too_many';

/**
 * Effectif hors des bornes de la catégorie (`category_limits`, docs/adr/0125 § 3) : un avertissement,
 * jamais un refus. null : dans les bornes, sans catégorie ou sans bornes au règlement.
 */
export function fencerCountIssue(
  count: number,
  category: string | null,
  categories: ReadonlyArray<{ id: string; minFighters?: number; maxFighters?: number }> | undefined
): FencerCountIssue | null {
  const bounds = categories?.find(c => c.id === category);
  if (bounds?.minFighters !== undefined && count < bounds.minFighters) return 'too_few';
  if (bounds?.maxFighters !== undefined && count > bounds.maxFighters) return 'too_many';
  return null;
}

/**
 * Kata et solo : une prestation par tireur, titrée d'un libellé et de son numéro de passage, jamais
 * d'un nom (docs/adr/0088).
 */
export function individualPerformances(
  fencerIds: readonly string[],
  label: string,
  orders: readonly number[]
): Array<{ title: string; order: number; fencerIds: string[] }> {
  const first = nextOrderOf(orders);
  return fencerIds.map((id, i) => ({
    title: `${label} ${first + i}`,
    order: first + i,
    fencerIds: [id],
  }));
}

/** Tireurs d'une prestation non sortie : ils ne se désinscrivent pas (docs/adr/0127 § 4). */
export const engagedFencerIds = (
  performances: ReadonlyArray<{ status: PerformanceStatus; fencerIds: readonly string[] }>
): Set<string> => new Set(performances.filter(p => !hasLeft(p.status)).flatMap(p => p.fencerIds));

/** Sorties d'une prestation, qui n'est jamais supprimée du journal. */
export const PERFORMANCE_EXITS = [
  { reason: 'withdrawal', status: 'withdrawn' },
  { reason: 'exclusion', status: 'excluded' },
  { reason: 'mistake', status: 'cancelled' },
] as const satisfies ReadonlyArray<{ reason: string; status: PerformanceStatus }>;
