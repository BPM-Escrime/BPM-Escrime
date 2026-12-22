/**
 * BPM - Escrime - Mode Club : poule d'entraînement entre pointés.
 * Règle pure : tournoi toutes rondes (rondes de Berger, docs/adr/0002), sans hasard ni heure.
 * Licensed under GPL-3.0
 */

import { generateRoundRobinOrder } from '../pools/poolMatchOrder';

export type ClubPoolPair = [string, string];

/** Combats d'une poule : chacun rencontre chacun une fois, dans l'ordre des rondes */
export function planClubPool(memberIds: readonly string[]): ClubPoolPair[] {
  const ids = [...new Set(memberIds)];
  if (ids.length < 2) return [];
  return generateRoundRobinOrder(ids.length).map(([a, b]) => [ids[a - 1], ids[b - 1]]);
}

/**
 * Premier combat de la file dont aucun tireur n'est déjà sur une piste.
 * Renvoie son index, ou -1 si tous sont occupés (ou file vide).
 */
export function nextClubPoolBout(
  queue: readonly ClubPoolPair[],
  busy: ReadonlySet<string>
): number {
  return queue.findIndex(([a, b]) => !busy.has(a) && !busy.has(b));
}
