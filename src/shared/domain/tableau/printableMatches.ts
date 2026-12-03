/**
 * Feuilles de match à imprimer d'un tableau (#2493).
 *
 * Un match a son résultat validé quand son vainqueur est connu : score validé, forfait, abandon
 * ou exclusion. Un score en cours (tablette, saisie partielle) sans vainqueur n'est pas validé ;
 * une correction qui efface le vainqueur rend le match de nouveau imprimable. Même règle pour le
 * tableau principal et les tableaux de placement : la fonction ne regarde que le match.
 */

export interface PrintableMatchLike {
  fencerA: unknown;
  fencerB: unknown;
  winner: unknown;
  isBye?: boolean;
}

export interface PrintableMatchesOptions {
  /** Retire les matchs dont le résultat est validé (réglage du poste `printPendingMatchesOnly`) */
  excludeRecorded: boolean;
}

/** Résultat validé : vainqueur connu (forfait, abandon et exclusion compris) */
export const isTableauResultRecorded = (m: PrintableMatchLike): boolean => m.winner != null;

/** Match disputable : deux tireurs connus, pas d'exempt */
export const isTableauMatchPlayable = (m: PrintableMatchLike): boolean =>
  !m.isBye && !!m.fencerA && !!m.fencerB;

/**
 * Matchs proposés à l'impression : disputables, et sans résultat validé si `excludeRecorded`.
 * Option éteinte : tous les matchs disputables, comme avant #2493.
 */
export function printableTableauMatches<T extends PrintableMatchLike>(
  matches: readonly T[],
  options: PrintableMatchesOptions
): T[] {
  return matches.filter(
    m => isTableauMatchPlayable(m) && !(options.excludeRecorded && isTableauResultRecorded(m))
  );
}
