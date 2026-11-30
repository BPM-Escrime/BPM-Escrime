/**
 * Appareils de piste et tablettes : limite de touches d'un match de barrage des ex aequo
 * (docs/adr/0049) lue par `getScoreLimit`, 5 touches même si les poules se tirent en 4 ou 10.
 */
import { describe, it, expect } from 'vitest';
import { Weapon } from '../../shared/types';
import type { ArenaMatch } from '../../shared/types/remote';
import { getScoreLimit, type ArenaOpsContext } from './arenaOps';

const ctx = (poolMax: number) =>
  ({
    sessionMatches: [
      { id: 'b1', status: 'not_started', poolId: 'bar', barrageId: 'bar', maxScore: 5 },
      { id: 'p1', status: 'not_started', poolId: 'pool-1' },
    ],
    sessionPoolMaxScore: poolMax,
    sessionTableMaxScore: 15,
    sessionWeapon: Weapon.EPEE,
  }) as unknown as ArenaOpsContext;

const match = (id: string) => ({ id, isTableau: false }) as unknown as ArenaMatch;

describe('getScoreLimit : barrage (docs/adr/0049)', () => {
  it('match de barrage : 5 touches, quel que soit le score des poules', () => {
    expect(getScoreLimit(ctx(4), match('b1'))).toBe(5);
    expect(getScoreLimit(ctx(10), match('b1'))).toBe(5);
  });

  it('match de poule ordinaire : score des poules', () => {
    expect(getScoreLimit(ctx(4), match('p1'))).toBe(4);
  });
});
