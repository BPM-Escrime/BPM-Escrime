/**
 * BPM - Escrime - Match d'une feuille imprimée (tableau, vagues)
 * Licensed under GPL-3.0
 */

export interface TableauMatchForPDF {
  id: string;
  round: number;
  position: number;
  fencerA: { id?: string; firstName?: string; lastName: string; club?: string } | null;
  fencerB: { id?: string; firstName?: string; lastName: string; club?: string } | null;
  scoreA: number | null;
  scoreB: number | null;
  winner: { id: string } | null;
  isBye: boolean;
  arena?: number | null;
  /** Libellé affiché à la place du nom du tour (ex. « Vague 2 — Poule 3 ») */
  label?: string;
  /** Code court du match (#2476), à la place du numéro d'ordre de la feuille */
  code?: string;
  /**
   * Début annoncé du tour du match (ISO), dernière version publiée du plan de la journée :
   * imprimé en heure sur la feuille et en en-tête de l'arbre (docs/adr/0079 §9, docs/adr/0064).
   * Absent ou null : case blanche, à remplir
   */
  announcedStart?: string | null;
  /**
   * Rang d'entrée dans le tableau (#1996) : devant le nom sur l'arbre (premier tour), colonne
   * « seed » des feuilles de match (tous les tours)
   */
  seedA?: number | null;
  seedB?: number | null;
}
