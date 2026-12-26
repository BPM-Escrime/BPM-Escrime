/**
 * BPM - Escrime - Carton que l'arbitre peut corriger à la tablette (docs/adr/0104 § 8)
 * Le dernier de son porteur (tireur, équipe, paire de cartons P), jamais un noir.
 * Licensed under GPL-3.0
 */

export interface HeldCard {
  id: string;
  /** Porteur : les cartons de même porteur forment une suite */
  holder: string;
  black: boolean;
}

/** `cards` : dans l'ordre où ils ont été donnés */
export function refereeMayCancel(cards: readonly HeldCard[], cardId: string): boolean {
  const card = cards.find(c => c.id === cardId);
  if (!card || card.black) return false;
  const own = cards.filter(c => c.holder === card.holder);
  return own[own.length - 1]?.id === cardId;
}
