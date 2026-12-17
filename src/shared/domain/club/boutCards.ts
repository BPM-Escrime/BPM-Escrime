/**
 * BPM - Escrime - Mode Club (docs/adr/0094) : cartons reçus par un membre sur un combat. Un carton
 * = une lettre (B blanc, J jaune, R rouge, N noir, P passivité). Fonctions pures (docs/adr/0002).
 * Licensed under GPL-3.0
 */

import type { ClubCardCode, ClubCardCounts } from '../../types/club';

/** Codes des cartons, dans l'ordre d'affichage */
export const CARD_CODES: readonly ClubCardCode[] = ['B', 'J', 'R', 'N', 'P'];

/** Nombre maximal de cartons gardés par côté et par combat */
export const MAX_BOUT_CARDS = 50;

const CODE_OF_TYPE: Readonly<Record<string, ClubCardCode>> = {
  white: 'B',
  yellow: 'J',
  red: 'R',
  black: 'N',
  'p-yellow': 'P',
  'p-red': 'P',
  'p-black': 'P',
};

/** Code d'un type de carton de la tablette ; undefined si inconnu */
export function cardCode(type: unknown): ClubCardCode | undefined {
  return typeof type === 'string' ? CODE_OF_TYPE[type] : undefined;
}

/** Chaîne de lettres d'une liste de cartons (types inconnus écartés, 50 au plus) */
export function boutCardsString(types: readonly unknown[]): string {
  const out: string[] = [];
  for (const t of types) {
    const c = cardCode(t);
    if (c) out.push(c);
    if (out.length >= MAX_BOUT_CARDS) break;
  }
  return out.join('');
}

/** Chaîne relue en base : lettres connues seulement ; undefined si absente (NULL) */
export function normalizeCards(s: unknown): string | undefined {
  if (typeof s !== 'string') return undefined;
  return [...s]
    .filter(c => (CARD_CODES as readonly string[]).includes(c))
    .slice(0, MAX_BOUT_CARDS)
    .join('');
}

export function emptyCardCounts(): ClubCardCounts {
  return { B: 0, J: 0, R: 0, N: 0, P: 0 };
}

/** Ajoute les cartons d'une chaîne aux compteurs (chaîne absente : rien) */
export function addCards(counts: ClubCardCounts, s: string | undefined): void {
  if (!s) return;
  for (const c of s) {
    if ((CARD_CODES as readonly string[]).includes(c)) counts[c as ClubCardCode]++;
  }
}

/** Total des cartons d'un compteur */
export function totalCards(counts: ClubCardCounts): number {
  return CARD_CODES.reduce((n, c) => n + counts[c], 0);
}
