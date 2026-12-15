/**
 * BPM - Escrime - Réglage `plate` de la phase tableau : la consolante (docs/adr/0078). Séparé de
 * `plate.ts` pour que la formule le lise sans charger le calcul du tableau. Domaine pur.
 * Licensed under GPL-3.0
 */

/** Entrants de la consolante : éliminés des poules, perdants du premier tour, ou les deux */
export const PLATE_ENTRANTS = ['pool', 'firstRound', 'both'] as const;
export type PlateEntrants = (typeof PLATE_ENTRANTS)[number];

/** Réglage `plate` de la phase tableau (docs/adr/0078) */
export interface PlateSettings {
  entrants: PlateEntrants;
  /** Match pour la 3e place de la consolante */
  thirdPlace: boolean;
}

/** Réglage valide (forme seulement : les contrôles de structure sont dans la formule) */
export function isPlateSettings(v: unknown): v is PlateSettings {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const s = v as Record<string, unknown>;
  return (
    (PLATE_ENTRANTS as readonly unknown[]).includes(s.entrants) && typeof s.thirdPlace === 'boolean'
  );
}

/** Les éliminés des poules entrent en consolante */
export const takesPoolEliminated = (s: PlateSettings): boolean => s.entrants !== 'firstRound';
/** Les perdants du premier tour entrent en consolante */
export const takesFirstRoundLosers = (s: PlateSettings): boolean => s.entrants !== 'pool';
