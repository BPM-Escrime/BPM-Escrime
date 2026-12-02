/**
 * BPM - Escrime - Mode Club (#2530, docs/adr/0055) : zones du corps touchées. Compteurs
 * indépendants de tout barème de points. Fonctions pures (docs/adr/0002).
 * Licensed under GPL-3.0
 */

import type { BodyZoneCode, BodyZoneCounts } from '../../types/club';

/** Zones du corps : B bras, A avant-bras, M main, J jambe, C cuisse, P pied, T tête, R tronc */
export const BODY_ZONE_CODES: readonly BodyZoneCode[] = ['B', 'A', 'M', 'J', 'C', 'P', 'T', 'R'];

/** Lettres gardées par combat et par côté */
export const MAX_BODY_ZONES = 200;

export function emptyBodyZoneCounts(): BodyZoneCounts {
  return { B: 0, A: 0, M: 0, J: 0, C: 0, P: 0, T: 0, R: 0 };
}

export function isBodyZoneCode(z: unknown): z is BodyZoneCode {
  return typeof z === 'string' && (BODY_ZONE_CODES as readonly string[]).includes(z);
}

/**
 * Zones reçues d'une tablette (valeur quelconque) → liste d'une lettre par touche, alphabet
 * fermé, au plus MAX_BODY_ZONES ; lettres inconnues écartées, non-tableau → liste vide
 */
export function bodyZoneList(list: unknown): BodyZoneCode[] {
  return Array.isArray(list) ? list.filter(isBodyZoneCode).slice(0, MAX_BODY_ZONES) : [];
}

/** Liste de zones → chaîne d'une lettre par touche ; lettres inconnues écartées */
export function bodyZonesString(list: readonly unknown[]): string {
  return list.filter(isBodyZoneCode).slice(0, MAX_BODY_ZONES).join('');
}

/** Ajoute les zones d'un combat (« BJB ») aux compteurs ; lettres inconnues ignorées */
export function addBodyZones(counts: BodyZoneCounts, zones: string | null | undefined): void {
  for (const z of zones ?? '') if (isBodyZoneCode(z)) counts[z]++;
}
