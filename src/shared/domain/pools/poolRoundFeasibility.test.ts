/**
 * Tour de poules réalisable (règle S3 / S4 de la formule, docs/adr/0041, appliquée à l'effectif
 * réel du tour) : SM11 de la journée CD44 n°2, 4 tireurs pour un tour 2 en poules de 5 à 7.
 */
import { describe, expect, it } from 'vitest';
import { poolRoundBlock } from './poolRoundFeasibility';

describe('poolRoundBlock', () => {
  it('SM11 : 4 tireurs pour des poules de 5 au moins → tour impossible', () => {
    expect(poolRoundBlock(4, 5, 7)).toEqual({
      reason: 'below_pool_min',
      fencerCount: 4,
      sizeMin: 5,
      sizeMax: 7,
    });
  });

  it('assez de tireurs mais aucune répartition entre min et max', () => {
    expect(poolRoundBlock(8, 5, 7)).toMatchObject({ reason: 'not_poolable' });
  });

  it('réalisable : une poule ou plusieurs', () => {
    expect(poolRoundBlock(5, 5, 7)).toBeNull();
    expect(poolRoundBlock(7, 5, 7)).toBeNull();
    expect(poolRoundBlock(10, 5, 7)).toBeNull();
    expect(poolRoundBlock(4, 3, 7)).toBeNull();
  });

  it('tailles inconnues ou incohérentes : pas de verdict', () => {
    expect(poolRoundBlock(4, undefined, 7)).toBeNull();
    expect(poolRoundBlock(4, 5, undefined)).toBeNull();
    expect(poolRoundBlock(4, 6, 5)).toBeNull();
  });
});
