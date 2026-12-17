/**
 * BPM - Escrime - Phase d'un match de piste : poule (son numéro) ou tour du tableau (sa taille)
 * Pure : transmise aux écrans (overlay…) qui la traduisent eux-mêmes (#2846).
 * Licensed under GPL-3.0
 */

export interface MatchPhase {
  /** Taille du tour du tableau : 2 finale, 3 petite finale, 4 demi-finales, 8 quarts, 16, 32… */
  round?: number;
  /** Numéro de la poule (à partir de 1) */
  poolNumber?: number;
}

interface PhaseMatch {
  id: string;
  poolId?: string | null;
  isTableau?: boolean;
}

/** Identifiant d'un match de tableau : `<tour>-<position>` (« 32-14 ») */
const TABLEAU_ID = /^(\d+)-\d+$/;
/** Identifiant de poule synthétique de la session distante */
const SYNTHETIC_POOL_ID = /^pool-(\d+)$/;

/**
 * Phase d'un match, ou `{}` si elle est inconnue (barrage, match sans poule ni tour) : l'écran garde
 * alors le libellé de la piste. `knownPoolNumber` : numéro connu de la session, prioritaire.
 */
export function matchPhase(match: PhaseMatch, knownPoolNumber?: number | null): MatchPhase {
  if (match.isTableau || !match.poolId) {
    const round = TABLEAU_ID.exec(match.id);
    return round && Number(round[1]) >= 2 ? { round: Number(round[1]) } : {};
  }
  if (knownPoolNumber && knownPoolNumber > 0) return { poolNumber: knownPoolNumber };
  const synthetic = SYNTHETIC_POOL_ID.exec(match.poolId);
  return synthetic && Number(synthetic[1]) > 0 ? { poolNumber: Number(synthetic[1]) } : {};
}
