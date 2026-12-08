import { describe, expect, it } from 'vitest';
import {
  isTableauResultRecorded,
  printableTableauMatches,
  type PrintableMatchLike,
} from './printableMatches';

const A = { id: 'a' };
const B = { id: 'b' };
const C = { id: 'c' };
const D = { id: 'd' };

type M = PrintableMatchLike & { id: string; scoreA?: number | null; scoreB?: number | null };

const semi = (id: string, over: Partial<M> = {}): M => ({
  id,
  fencerA: A,
  fencerB: B,
  winner: null,
  isBye: false,
  ...over,
});

describe('printableTableauMatches (#2493)', () => {
  it('deux demi-finales dont une terminée : seule celle à jouer est proposée', () => {
    const matches = [semi('s1', { winner: A }), semi('s2', { fencerA: C, fencerB: D })];
    expect(printableTableauMatches(matches, { excludeRecorded: true }).map(m => m.id)).toEqual([
      's2',
    ]);
  });

  it('une saisie partielle (score sans vainqueur) reste imprimable', () => {
    const partial = semi('p', { scoreA: 7, scoreB: 4 });
    expect(isTableauResultRecorded(partial)).toBe(false);
    expect(printableTableauMatches([partial], { excludeRecorded: true })).toHaveLength(1);
  });

  it('un résultat annulé (vainqueur effacé) rétablit l’éligibilité', () => {
    const done = semi('x', { winner: A, scoreA: 15, scoreB: 3 });
    expect(printableTableauMatches([done], { excludeRecorded: true })).toHaveLength(0);
    const cancelled = { ...done, winner: null, scoreA: null, scoreB: null };
    expect(printableTableauMatches([cancelled], { excludeRecorded: true })).toHaveLength(1);
  });

  it('forfait ou abandon : résultat validé, exclu', () => {
    const forfeit = semi('f', { winner: B, scoreA: null, scoreB: null });
    expect(printableTableauMatches([forfeit], { excludeRecorded: true })).toHaveLength(0);
  });

  it('aucun match éligible : liste vide', () => {
    expect(
      printableTableauMatches([semi('1', { winner: A }), semi('2', { winner: B })], {
        excludeRecorded: true,
      })
    ).toEqual([]);
  });

  it('option éteinte : comportement d’avant, matchs saisis compris', () => {
    const matches = [semi('s1', { winner: A }), semi('s2')];
    expect(printableTableauMatches(matches, { excludeRecorded: false })).toHaveLength(2);
  });

  it('exempts et matchs sans deux tireurs jamais proposés', () => {
    const matches = [
      semi('bye', { fencerB: null, isBye: true, winner: A }),
      semi('wait', { fencerA: null }),
    ];
    expect(printableTableauMatches(matches, { excludeRecorded: false })).toEqual([]);
  });

  it('matchs de placement : même règle', () => {
    const placement = [semi('p5', { winner: C }), semi('p7')];
    expect(printableTableauMatches(placement, { excludeRecorded: true }).map(m => m.id)).toEqual([
      'p7',
    ]);
  });
});
