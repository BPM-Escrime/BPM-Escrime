import { describe, expect, it } from 'vitest';
import { nextClubPoolBout, planClubPool } from './clubPool';

describe('planClubPool', () => {
  it('moins de deux tireurs : aucun combat', () => {
    expect(planClubPool([])).toEqual([]);
    expect(planClubPool(['a'])).toEqual([]);
  });

  it('chacun rencontre chacun une fois', () => {
    for (const n of [2, 3, 4, 5, 6, 7]) {
      const ids = Array.from({ length: n }, (_, i) => `m${i}`);
      const pairs = planClubPool(ids);
      expect(pairs).toHaveLength((n * (n - 1)) / 2);
      const keys = new Set(pairs.map(([a, b]) => [a, b].sort().join('|')));
      expect(keys.size).toBe(pairs.length);
    }
  });

  it('ignore les doublons', () => {
    expect(planClubPool(['a', 'b', 'a'])).toHaveLength(1);
  });
});

describe('nextClubPoolBout', () => {
  const queue: [string, string][] = [
    ['a', 'b'],
    ['a', 'c'],
    ['c', 'd'],
  ];
  it('saute les combats dont un tireur est occupé', () => {
    expect(nextClubPoolBout(queue, new Set(['a']))).toBe(2);
    expect(nextClubPoolBout(queue, new Set())).toBe(0);
  });
  it('-1 si tous occupés', () => {
    expect(nextClubPoolBout(queue, new Set(['a', 'c']))).toBe(-1);
  });
});
