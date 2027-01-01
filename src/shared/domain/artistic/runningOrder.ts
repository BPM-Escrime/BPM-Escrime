/**
 * BPM - Escrime - Ordre de passage d'une épreuve artistique (docs/adr/0127 § 5), règles pures.
 * Types seuls importés : l'écran s'en sert sans embarquer le moteur de notation.
 * Licensed under GPL-3.0
 */

import type { PerformanceStatus } from './performanceStatus';

interface Ordered {
  readonly performanceId: string;
  readonly order: number;
}
type Planned = Ordered & { readonly status: PerformanceStatus };

const byOrder = (a: Ordered, b: Ordered) => a.order - b.order;

/** Prestations encore prévues, dans l'ordre de passage : les seules qui changent de place. */
export const plannedIdsOf = (performances: readonly Planned[]): string[] =>
  performances
    .filter(p => p.status === 'planned')
    .sort(byOrder)
    .map(p => p.performanceId);

/** La liste nomme chaque prestation prévue, une fois et elle seule ; rien à ordonner : refusée. */
export function isValidRunningOrder(
  performanceIds: readonly string[],
  performances: readonly Planned[]
): boolean {
  const planned = plannedIdsOf(performances);
  const listed = new Set(performanceIds);
  return (
    planned.length > 0 &&
    performanceIds.length === planned.length &&
    planned.every(id => listed.has(id))
  );
}

/**
 * Les prestations listées se partagent, dans l'ordre de la liste, les numéros qu'elles occupaient ;
 * les autres gardent le leur. Rendues par ordre de passage ; à numéro égal, l'ordre de la liste.
 */
export function applyRunningOrder<T extends Ordered>(
  performances: readonly T[],
  performanceIds: readonly string[]
): T[] {
  const listed = performanceIds.flatMap(id => performances.find(p => p.performanceId === id) ?? []);
  const numbers = listed.map(p => p.order).sort((a, b) => a - b);
  return [
    ...performances.filter(p => !performanceIds.includes(p.performanceId)),
    ...listed.map((p, i) => ({ ...p, order: numbers[i] })),
  ].sort(byOrder);
}

/** Tirage au sort des prestations prévues (Fisher-Yates), hasard injecté (docs/adr/0002). */
export function drawRunningOrder(performances: readonly Planned[], random: () => number): string[] {
  const ids = plannedIdsOf(performances);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}
