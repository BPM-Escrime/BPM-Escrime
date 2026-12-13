/**
 * BPM - Escrime - Tour de poules réalisable : assez de tireurs pour la taille de poule du tour.
 * Même règle que les contrôles de structure S3 et S4 de la formule (docs/adr/0041), appliquée à
 * l'effectif réel du tour suivant (tireurs pointés à son appel). Domaine pur.
 * Licensed under GPL-3.0
 */
import { poolable } from '../formula/formulaStructure';

/** Motif : moins de tireurs que la taille minimale, ou répartition impossible entre min et max */
export type PoolRoundBlockReason = 'below_pool_min' | 'not_poolable';

export interface PoolRoundBlock {
  reason: PoolRoundBlockReason;
  fencerCount: number;
  sizeMin: number;
  sizeMax: number;
}

/**
 * Tour impossible à tirer avec `fencerCount` tireurs en poules de `sizeMin` à `sizeMax` ;
 * null : réalisable, ou tailles inconnues
 */
export function poolRoundBlock(
  fencerCount: number,
  sizeMin: number | undefined,
  sizeMax: number | undefined
): PoolRoundBlock | null {
  if (!sizeMin || !sizeMax || sizeMax < sizeMin) return null;
  if (fencerCount < sizeMin) return { reason: 'below_pool_min', fencerCount, sizeMin, sizeMax };
  if (!poolable(fencerCount, sizeMin, sizeMax))
    return { reason: 'not_poolable', fencerCount, sizeMin, sizeMax };
  return null;
}
