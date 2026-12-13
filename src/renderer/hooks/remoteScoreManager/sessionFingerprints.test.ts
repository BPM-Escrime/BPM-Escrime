/** Empreintes des poules envoyées au serveur distant : poule dédoublée (docs/adr/0074 §8) */
import { describe, it, expect } from 'vitest';
import type { Match, Pool } from '../../../shared/types';
import { poolMatchesKey, poolsLayoutKey } from './sessionFingerprints';

const pool = (strips: number[], matchStrips: number[]) =>
  ({
    id: 'p1',
    strip: strips[0],
    strips,
    matches: matchStrips.map(
      (strip, i) =>
        ({ id: `m${i}`, number: i + 1, strip, status: 'not_started' }) as unknown as Match
    ),
  }) as unknown as Pool;

describe('sessionFingerprints', () => {
  it('pistes d’une poule dédoublée : la seconde piste changée se renvoie', () => {
    expect(poolsLayoutKey([pool([4, 5], [])])).not.toBe(poolsLayoutKey([pool([4, 6], [])]));
  });

  it('poule ordinaire : empreinte inchangée (n° de piste seul)', () => {
    expect(poolsLayoutKey([pool([4], [])])).toBe('p1@4');
  });

  it('piste ou numéro d’un match changé : les matchs se renvoient', () => {
    const before = poolMatchesKey([pool([4, 5], [4, 5])]);
    expect(poolMatchesKey([pool([4, 6], [4, 6])])).not.toBe(before);
    expect(poolMatchesKey([pool([4, 5], [4, 5])])).toBe(before);
  });
});
