import { describe, it, expect } from 'vitest';
import { sideOfFencer } from './sideOfFencer';

describe('sideOfFencer (carton noir à l’écran, ADR-0104)', () => {
  const matches = [{ id: 'c1', fencerA: { id: 'a' }, fencerB: { id: 'b' } }];

  it('côté du tireur ; jamais deviné', () => {
    expect(sideOfFencer(matches, 'c1', 'a')).toBe('A');
    expect(sideOfFencer(matches, 'c1', 'b')).toBe('B');
    expect(sideOfFencer(matches, 'inconnu', 'a')).toBeUndefined();
    expect(sideOfFencer(matches, 'c1', 'z')).toBeUndefined();
  });
});
