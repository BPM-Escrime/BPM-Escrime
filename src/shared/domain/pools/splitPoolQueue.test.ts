/**
 * Poule dédoublée sur les arènes (docs/adr/0074 §8) : série, tireurs en piste, match suivant,
 * pistes d'une poule déplacée.
 */
import { describe, it, expect } from 'vitest';
import { fencersOnStrip, nextSeriesBout, seriesBouts, stripsForMovedPool } from './splitPoolQueue';

const bout = (id: string, number: number, a: string, b: string, strip: number) => ({
  id,
  number,
  strip,
  fencerA: { id: a },
  fencerB: { id: b },
});

// Poule de 4 sur 2 pistes (4, 5) : créneaux de 2 matchs sans tireur commun
const pool = [
  bout('m1', 1, 'a', 'b', 4),
  bout('m2', 2, 'c', 'd', 5),
  bout('m3', 3, 'a', 'c', 4),
  bout('m4', 4, 'b', 'd', 5),
  bout('m5', 5, 'a', 'd', 4),
  bout('m6', 6, 'b', 'c', 5),
];

describe('splitPoolQueue', () => {
  it('série d’une arène : ses matchs, dans l’ordre des numéros', () => {
    const shuffled = [pool[4], pool[0], pool[2], pool[1]];
    expect(seriesBouts(shuffled, m => m.strip === 4).map(m => m.id)).toEqual(['m1', 'm3', 'm5']);
  });

  it('tireurs en piste : ceux des matchs chargés ailleurs', () => {
    expect([...fencersOnStrip([pool[1], null, undefined])].sort()).toEqual(['c', 'd']);
  });

  it('match suivant : le premier restant sans tireur en piste', () => {
    const series = seriesBouts(pool, m => m.strip === 4);
    const left = (done: string[]) => (m: { id: string }) => !done.includes(m.id);
    expect(nextSeriesBout(series, left([]), new Set())).toEqual({ kind: 'match', match: pool[0] });
    // m3 (a-c) bloqué par c en piste : l’arène prend m5 (a-d) ? d en piste aussi → attente
    expect(nextSeriesBout(series, left(['m1']), new Set(['c', 'd']))).toEqual({ kind: 'waiting' });
    // seul c en piste : m3 attend, m5 passe
    expect(nextSeriesBout(series, left(['m1']), new Set(['c']))).toEqual({
      kind: 'match',
      match: pool[4],
    });
    expect(nextSeriesBout(series, left(['m1', 'm3', 'm5']), new Set())).toEqual({ kind: 'done' });
  });

  it('pistes d’une poule déplacée : suivantes, sinon consécutives, sinon libres quelconques', () => {
    const free = (busy: number[]) => (s: number) => !busy.includes(s);
    expect(stripsForMovedPool(3, 2, 6, free([]))).toEqual([3, 4]);
    // Suivante prise : pistes consécutives avec la précédente (§6)
    expect(stripsForMovedPool(3, 2, 6, free([4]))).toEqual([3, 2]);
    expect(stripsForMovedPool(3, 3, 6, free([5]))).toEqual([3, 2, 4]);
    expect(stripsForMovedPool(3, 3, 6, free([4]))).toEqual([3, 1, 2]);
    // Aucune fenêtre consécutive : les pistes libres les plus proches
    expect(stripsForMovedPool(3, 2, 6, free([2, 4]))).toEqual([3, 1]);
    expect(stripsForMovedPool(6, 2, 6, free([1, 2, 3, 4, 5]))).toBeNull();
    expect(stripsForMovedPool(3, 2, 6, free([3]))).toBeNull();
    expect(stripsForMovedPool(3, 1, 6, free([]))).toEqual([3]);
  });
});
