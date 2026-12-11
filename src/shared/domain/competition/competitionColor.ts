/**
 * BPM - Escrime - Couleur d'une épreuve : liseré des cartes de l'accueil, bandeau, onglet (#2683).
 * Règles pures : le hasard est injecté (docs/adr/0002).
 * Licensed under GPL-3.0
 */

/** Palette proposée à la création et dans les propriétés */
export const COMPETITION_COLORS: readonly string[] = [
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#EC4899',
  '#06B6D4',
  '#84CC16',
  '#F97316',
  '#6366F1',
];

/** Couleur d'une épreuve créée sans couleur (journée, import, MCP) */
export const DEFAULT_COMPETITION_COLOR = '#3B82F6';

const HEX = /^#[0-9a-f]{6}$/i;

/** Couleur hexadécimale #RRGGBB, en majuscules ; null si la valeur n'en est pas une */
export function normalizeCompetitionColor(value: string): string | null {
  const v = value.trim();
  return HEX.test(v) ? v.toUpperCase() : null;
}

/** Couleur tirée dans la palette ; `random` renvoie un nombre dans [0, 1[ */
export function pickCompetitionColor(random: () => number): string {
  const n = COMPETITION_COLORS.length;
  const i = Math.min(n - 1, Math.max(0, Math.floor(random() * n)));
  return COMPETITION_COLORS[i];
}
