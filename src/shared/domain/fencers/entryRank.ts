/**
 * BPM - Escrime - Rang d'entrée d'un tireur ou d'une équipe (#2673) : une seule lecture du
 * classement saisi ou importé (`ranking`, 1 = le meilleur). Un classement absent, nul, négatif
 * ou non fini veut dire « non classé » : BellePoule et l'extranet FFE écrivent 0. Les non classés
 * passent après les classés ; leur ordre entre eux reste celui de l'appelant (tri stable).
 * Sert au serpentin des poules, aux départages par rang d'entrée, au tirage du tableau, à
 * l'ordre d'entrée (ADR-0048), au tableau des équipes et aux KPI. Domaine pur.
 * Licensed under GPL-3.0
 */

/** Entrant au rang d'entrée : tireur ou équipe */
export interface EntryRanked {
  ranking?: number | null;
}

/** Classement valide : nombre fini > 0 ; sinon null (non classé : absent, 0, négatif, NaN…) */
export function entryRankValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/** Rang d'entrée d'un tireur ou d'une équipe ; null : non classé */
export function entryRankOf(entrant: EntryRanked | null | undefined): number | null {
  return entryRankValue(entrant?.ranking);
}

/** Clé de tri du rang d'entrée : non classé à +∞ */
export function entryRankKey(entrant: EntryRanked | null | undefined): number {
  return entryRankOf(entrant) ?? Number.POSITIVE_INFINITY;
}

/**
 * Comparateur du rang d'entrée : classés par rang croissant, non classés après ; 0 à rang égal
 * ou entre deux non classés (le tri stable garde l'ordre de l'appelant)
 */
export function compareEntryRank(
  a: EntryRanked | null | undefined,
  b: EntryRanked | null | undefined
): number {
  const ra = entryRankOf(a);
  const rb = entryRankOf(b);
  if (ra === rb) return 0;
  if (ra === null) return 1;
  if (rb === null) return -1;
  return ra - rb;
}
