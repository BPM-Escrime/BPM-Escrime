import { describe, it, expect } from 'vitest';
import { diskUsage, DISK_WARNING_PERCENT } from './diskUsage';

describe('diskUsage (ADR-0095 § 10)', () => {
  it('seuil de 80 %', () => {
    expect(DISK_WARNING_PERCENT).toBe(80);
  });

  it('en dessous de 80 % : pas d’avertissement', () => {
    expect(diskUsage(100, 21)).toMatchObject({ usedBytes: 79, usedPercent: 79, warning: false });
  });

  it('à 80 % exactement et au-delà : avertissement', () => {
    expect(diskUsage(100, 20)).toMatchObject({ usedPercent: 80, warning: true });
    expect(diskUsage(100, 0)).toMatchObject({ usedPercent: 100, warning: true });
  });

  it('79,6 % arrondi à 80 mais sans avertissement : le seuil porte sur la valeur exacte', () => {
    expect(diskUsage(1000, 204)).toMatchObject({ usedPercent: 80, warning: false });
  });

  it('mesure illisible : null', () => {
    for (const [total, free] of [
      [0, 0],
      [-1, 0],
      [100, -1],
      [100, 101],
      [Number.NaN, 5],
      [100, Number.POSITIVE_INFINITY],
    ]) {
      expect(diskUsage(total, free)).toBeNull();
    }
  });
});
