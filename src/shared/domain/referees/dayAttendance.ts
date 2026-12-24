/**
 * BPM - Escrime - Arbitres de la journée : épreuves choisies et pointage unique
 * (#2497, docs/adr/0111)
 * Licensed under GPL-3.0
 */

/** Arbitre de la journée : épreuve choisie ; aucune liste = toutes les épreuves */
export function competitionSelected(
  ref: { competitionIds?: readonly string[] | null },
  competitionId: string
): boolean {
  return !ref.competitionIds || ref.competitionIds.includes(competitionId);
}

/**
 * Pointage reporté sur la fiche d'épreuve ; null : la journée ne pointe pas cet arbitre,
 * chaque épreuve garde le sien
 */
export function checkInStatus(
  present: boolean | null | undefined
): 'available' | 'unavailable' | null {
  if (present === null || present === undefined) return null;
  return present ? 'available' : 'unavailable';
}

/** Sort d'une fiche d'arbitre dans une épreuve retirée de la liste (docs/adr/0111 §3) */
export function removalOutcome(fiche: {
  active: boolean;
  history: boolean;
}): 'refuse' | 'keep' | 'delete' {
  if (fiche.active) return 'refuse';
  return fiche.history ? 'keep' : 'delete';
}
