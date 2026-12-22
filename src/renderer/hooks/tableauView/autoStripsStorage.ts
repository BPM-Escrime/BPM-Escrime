/**
 * BPM - Escrime - Case « Assignation auto des pistes » mémorisée par épreuve (#2928)
 * Préférence du poste, comme la publication GREG automatique.
 * Licensed under GPL-3.0
 */
const storageKey = (competitionId: string) => `tableau-auto-strips:${competitionId}`;

export function readAutoStrips(competitionId?: string): boolean {
  if (!competitionId) return false;
  try {
    return localStorage.getItem(storageKey(competitionId)) === '1';
  } catch {
    return false;
  }
}

export function writeAutoStrips(competitionId: string | undefined, on: boolean): void {
  if (!competitionId) return;
  try {
    if (on) localStorage.setItem(storageKey(competitionId), '1');
    else localStorage.removeItem(storageKey(competitionId));
  } catch {
    /* stockage indisponible : l'état reste en mémoire */
  }
}
