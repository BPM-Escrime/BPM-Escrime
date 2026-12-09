/**
 * BPM - Escrime - Cartons P (non-combativité, t.124) : types et rangement en table, module
 * feuille (dépôt, rejeu du journal) ; règles : `passivityCards.ts` (docs/adr/0028 § 5 bis).
 * Licensed under GPL-3.0
 */

/** Escalade t.124 (FIE, août 2026) sur la rencontre : rouge P, puis noir P */
export const PASSIVITY_STEPS = ['red', 'black'] as const;
/**
 * Type d'un carton P enregistré. `yellow` : jaune P donné avant l'amendement du 2026-12-09 de
 * l'ADR-0028 (t.124 de décembre 2025), lu seulement, hors de la suite
 */
export type PassivityCardType = (typeof PASSIVITY_STEPS)[number] | 'yellow';
const PASSIVITY_TYPES: readonly string[] = ['yellow', ...PASSIVITY_STEPS];

/** Carton P qui compte dans la suite (le jaune P d'avant le 2026-12-09 n'y compte pas) */
export const isPassivityStep = (type: PassivityCardType): boolean => type !== 'yellow';

/** Rangement dans team_match_cards : team_id NULL, type préfixé (migration 49) */
export const PASSIVITY_TYPE_PREFIX = 'p_';
export const PASSIVITY_REASON = 'passivity';

/** Type rangé en table (`p_red`…) → type du carton ; null : pas un carton P */
export function passivityTypeOf(stored: string): PassivityCardType | null {
  if (!stored.startsWith(PASSIVITY_TYPE_PREFIX)) return null;
  const type = stored.slice(PASSIVITY_TYPE_PREFIX.length);
  return PASSIVITY_TYPES.includes(type) ? (type as PassivityCardType) : null;
}
