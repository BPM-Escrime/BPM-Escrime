/**
 * Places disputées par tour d'un tableau de classement (#2492)
 */
import { describe, it, expect } from 'vitest';
import type { Fencer, PoolRanking } from '../../types';
import {
  buildConsolationBracket,
  consolationLastPlace,
  consolationRoundPlaces,
} from './tableauCalculations';

const ranking = (from: number, count: number): PoolRanking[] =>
  Array.from(
    { length: count },
    (_, i) =>
      ({
        fencer: { id: `f${from + i}`, lastName: `T${from + i}` } as unknown as Fencer,
        rank: from + i,
      }) as unknown as PoolRanking
  );

describe('consolationRoundPlaces (#2492)', () => {
  it('tableau de classement 5–8 : tour de 4, finale, match pour la 3e place', () => {
    const b = buildConsolationBracket(ranking(5, 4), 5, 8, 'main');
    expect(consolationRoundPlaces(b, 4)).toEqual({ fromPlace: 5, toPlace: 8 });
    expect(consolationRoundPlaces(b, 2)).toEqual({ fromPlace: 5, toPlace: 6 });
    expect(consolationRoundPlaces(b, 3)).toEqual({ fromPlace: 7, toPlace: 8 });
  });

  it('tableau de classement 9–16 : tour de 8', () => {
    const b = buildConsolationBracket(ranking(9, 8), 9, 16, 'main');
    expect(consolationRoundPlaces(b, 8)).toEqual({ fromPlace: 9, toPlace: 16 });
    expect(consolationRoundPlaces(b, 4)).toEqual({ fromPlace: 9, toPlace: 12 });
  });

  it('borné à la dernière place réelle, même calcul que le nom du tableau', () => {
    const b = buildConsolationBracket(ranking(5, 3), 5, 8, 'main');
    expect(consolationLastPlace(5, 3)).toBe(7);
    expect(b.name).toBe('Places 5–7');
    expect(consolationRoundPlaces(b, 4)).toEqual({ fromPlace: 5, toPlace: 7 });
  });
});
