/**
 * BPM - Escrime - Poules écrites en base par une version précédente (`preparedPools` de
 * getCompetitionState, lecture seule, docs/adr/0017) : elles ne valent que pour le tour où elles
 * ont été tirées, le premier, avant toute clôture. Un tour suivant non tiré (tour 2 après
 * closePoolRound) n'en hérite pas : ce seraient les poules et les scores du tour 1. Domaine pur.
 * Licensed under GPL-3.0
 */

/** Les poules en base valent-elles pour le tour courant de cet état ? (pas d'état : tour 1) */
export const preparedPoolsApply = (
  state: { currentPoolRound?: number; poolHistory?: readonly unknown[] } | null | undefined
): boolean => (state?.currentPoolRound ?? 1) <= 1 && (state?.poolHistory?.length ?? 0) === 0;
