import { describe, it, expect } from 'vitest';
import { matchPhase } from './matchPhase';

describe('matchPhase (#2846)', () => {
  it('tableau : taille du tour tirée de l’identifiant', () => {
    expect(matchPhase({ id: '32-14', isTableau: true })).toEqual({ round: 32 });
    expect(matchPhase({ id: '2-1', isTableau: true })).toEqual({ round: 2 });
    expect(matchPhase({ id: '3-1', isTableau: true })).toEqual({ round: 3 });
    expect(matchPhase({ id: '8-2' })).toEqual({ round: 8 });
  });

  it('poule : numéro connu de la session, sinon identifiant synthétique', () => {
    expect(matchPhase({ id: 'm1', poolId: 'uuid-x' }, 3)).toEqual({ poolNumber: 3 });
    expect(matchPhase({ id: 'm1', poolId: 'pool-4' })).toEqual({ poolNumber: 4 });
  });

  it('phase inconnue : rien (l’écran garde « Piste N »)', () => {
    expect(matchPhase({ id: 'm1', poolId: 'uuid-x' })).toEqual({});
    expect(matchPhase({ id: 'm1', poolId: 'uuid-x' }, 0)).toEqual({});
    expect(matchPhase({ id: 'abc', isTableau: true })).toEqual({});
    expect(matchPhase({ id: '1-1', isTableau: true })).toEqual({});
  });
});
