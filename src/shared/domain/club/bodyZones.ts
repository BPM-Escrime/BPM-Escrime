/**
 * BPM - Escrime - Mode Club (#2530, docs/adr/0055) : zones du corps touchées. Chaque zone donne
 * une zone de touche A / B / C (ADR-0058). Fonctions pures (docs/adr/0002).
 * Licensed under GPL-3.0
 */

import type { BodyZoneCode, BodyZoneCounts } from '../../types/club';

/**
 * Zones du corps : B bras, A avant-bras, M main, J jambe, C cuisse, P pied, T tête, R tronc,
 * H manche du sabre. A, C et P ne sont plus saisies (ADR-0058) : lues pour l'historique.
 */
export const BODY_ZONE_CODES: readonly BodyZoneCode[] = [
  'B',
  'A',
  'M',
  'J',
  'C',
  'P',
  'T',
  'R',
  'H',
];

/** Zones proposées à la saisie (tablette), dans l'ordre des boutons (ADR-0058) */
export const BODY_ZONE_INPUT_CODES: readonly BodyZoneCode[] = ['B', 'J', 'M', 'H', 'R', 'T'];

/**
 * Zones saisies pour une arme : épée, fleuret et sabre n'ont pas la manche du sabre `H`
 * (ADR-0058, #2559) ; Sabre Laser et autres armes : les six.
 */
export function bodyZoneInputCodes(weapon: string | null | undefined): readonly BodyZoneCode[] {
  return weapon === 'E' || weapon === 'F' || weapon === 'S'
    ? BODY_ZONE_INPUT_CODES.filter(c => c !== 'H')
    : BODY_ZONE_INPUT_CODES;
}

/** Zones retirées de la saisie, montrées seulement si l'historique en contient */
export const BODY_ZONE_LEGACY_CODES: readonly BodyZoneCode[] = ['A', 'C', 'P'];

/**
 * Zone de touche (A 1 pt, B 3 pts, C 5 pts) donnée par une zone du corps (ADR-0058) :
 * main et manche du sabre → A ; bras, jambe → B ; tête et tronc → C. Codes retirés
 * (avant-bras, cuisse, pied) → B.
 */
export const BODY_ZONE_TOUCH: Readonly<Record<BodyZoneCode, 'A' | 'B' | 'C'>> = {
  M: 'A',
  H: 'A',
  B: 'B',
  A: 'B',
  J: 'B',
  C: 'B',
  P: 'B',
  T: 'C',
  R: 'C',
};

/** Lettres gardées par combat et par côté */
export const MAX_BODY_ZONES = 200;

export function emptyBodyZoneCounts(): BodyZoneCounts {
  return { B: 0, A: 0, M: 0, J: 0, C: 0, P: 0, T: 0, R: 0, H: 0 };
}

export function isBodyZoneCode(z: unknown): z is BodyZoneCode {
  return typeof z === 'string' && (BODY_ZONE_CODES as readonly string[]).includes(z);
}

/** Liste de zones → chaîne d'une lettre par touche ; lettres inconnues écartées */
export function bodyZonesString(list: readonly unknown[]): string {
  return list.filter(isBodyZoneCode).slice(0, MAX_BODY_ZONES).join('');
}

/** Zone de touche (A / B / C) d'une zone du corps ; null si code inconnu */
export function bodyZoneTouch(code: unknown): 'A' | 'B' | 'C' | null {
  return isBodyZoneCode(code) ? BODY_ZONE_TOUCH[code] : null;
}

/** Palier de points d'une zone de touche (bouton +1 / +3 / +5 de la tablette) */
const TOUCH_SLOT: Readonly<Record<'A' | 'B' | 'C', 1 | 3 | 5>> = { A: 1, B: 3, C: 5 };

/**
 * Palier de la touche marquée par un clic sur une zone du corps (ADR-0058) : 1 / 3 / 5 selon la
 * zone de touche ; toujours 1 en olympique sans barème (pas de +3 / +5). Null si code inconnu.
 * Les points réels sont ceux du barème du combat pour ce palier.
 */
export function bodyZoneSlot(code: unknown, olympicWithoutScale: boolean): 1 | 3 | 5 | null {
  const touch = bodyZoneTouch(code);
  if (touch === null) return null;
  return olympicWithoutScale ? 1 : TOUCH_SLOT[touch];
}

/**
 * Touches par zone de touche (A / B / C) déduites des zones du corps (ADR-0058) : sert aux
 * mannequins A/B/C quand la tablette n'a pas compté de zones de touche (saisie au corps).
 */
export function touchZonesFromBody(counts: BodyZoneCounts): { A: number; B: number; C: number } {
  const out = { A: 0, B: 0, C: 0 };
  for (const z of BODY_ZONE_CODES) out[BODY_ZONE_TOUCH[z]] += counts[z] ?? 0;
  return out;
}

/**
 * Zones de touche A / B / C d'un membre : celles de la tablette (Sabre Laser) si comptées, sinon
 * déduites des zones du corps (ADR-0058). Absents (ancien poste) → zéro.
 */
export function touchZonesOf(
  zones: { A: number; B: number; C: number } | undefined,
  corps: BodyZoneCounts | undefined
): { A: number; B: number; C: number } {
  if (zones && zones.A + zones.B + zones.C > 0) return zones;
  return touchZonesFromBody(corps ?? emptyBodyZoneCounts());
}

/** Ajoute les zones d'un combat (« BJB ») aux compteurs ; lettres inconnues ignorées */
export function addBodyZones(counts: BodyZoneCounts, zones: string | null | undefined): void {
  for (const z of zones ?? '') if (isBodyZoneCode(z)) counts[z]++;
}
