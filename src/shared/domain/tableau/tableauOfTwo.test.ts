/**
 * Tableau de 2 (#2666) : 2 qualifiés → finale directe, sans exempt ni petite finale ; codes,
 * export XML, classement final, PV de tirage et arbre PDF compris. Tableaux de classement :
 * forme inchangée (au moins 4, identifiants rejoués, docs/adr/0017).
 */
import { describe, expect, it } from 'vitest';
import type { PoolRanking } from '../../types';
import {
  autoFillAllPositions,
  calculateFinalResults,
  consolationTableauSize,
  getTableauSize,
  isTableauDone,
  mainTableauSize,
  planTableau,
  tableauEmplacements,
} from './tableauCalculations';
import { calculateTableSize } from './tableSeeding';
import { individualMatchCodes } from './matchCode';
import { tableauMatchCount } from './tableauMatchCount';
import { finalRanking } from '../ranking/finalRanking';
import { individualBracket, layoutSuites } from '../../utils/xmlTableauSuites';
import { generateBracketTreeHTML } from '../../utils/pdfExport/bracketTreePdf';

const mkRanking = (n: number): PoolRanking[] =>
  Array.from({ length: n }, (_, i) => ({
    fencer: { id: `f${i + 1}`, firstName: `F${i + 1}`, lastName: `L${i + 1}` } as never,
    rank: i + 1,
    victories: 0,
    defeats: 0,
    matchesPlayed: 0,
    touchesScored: 0,
    touchesReceived: 0,
    index: 0,
    ratio: 0,
  }));

describe('taille du tableau (#2666)', () => {
  it('2 tireurs : tableau de 2, comme calculateTableSize ; 3 tireurs : tableau de 4', () => {
    expect(getTableauSize(2)).toBe(2);
    expect(getTableauSize(2)).toBe(calculateTableSize(2));
    expect(getTableauSize(3)).toBe(4);
    for (const n of [2, 3, 5, 9, 17, 33, 65, 129])
      expect(getTableauSize(n)).toBe(calculateTableSize(n));
  });

  it('tableau principal de 2, avec ou sans « toutes les places »', () => {
    expect(mainTableauSize(2, false)).toBe(2);
    expect(mainTableauSize(2, true)).toBe(2);
    // Inchangé au-delà de 2
    expect(mainTableauSize(3, false)).toBe(4);
    expect(mainTableauSize(3, true)).toBe(4);
  });

  it('tableau de classement à 2 tireurs : forme inchangée (taille 4)', () => {
    expect(consolationTableauSize(2)).toBe(4);
    expect(consolationTableauSize(3)).toBe(4);
    expect(consolationTableauSize(5)).toBe(8);
  });
});

describe('tableau de 2 : finale directe (#2666)', () => {
  for (const opts of [
    { playAllPositions: false, thirdPlaceMatch: false },
    { playAllPositions: false, thirdPlaceMatch: true },
    { playAllPositions: true, thirdPlaceMatch: true },
  ]) {
    it(`un seul match, sans exempt ni petite finale (${JSON.stringify(opts)})`, () => {
      const plan = planTableau(mkRanking(2), opts);
      expect(plan.size).toBe(2);
      expect(plan.matches).toHaveLength(1);
      const [final] = plan.matches;
      expect(final).toMatchObject({ id: '2-0', round: 2, position: 0, isBye: false, winner: null });
      expect([final.fencerA?.id, final.fencerB?.id]).toEqual(['f1', 'f2']);
      expect([final.seedA, final.seedB]).toEqual([1, 2]);
    });
  }

  it('tirage du tableau (docs/adr/0045) : tableau de 2 aussi', () => {
    const plan = planTableau(
      mkRanking(2),
      { playAllPositions: false, thirdPlaceMatch: true },
      { mode: 'random', seed: 7 }
    );
    expect(plan.size).toBe(2);
    expect(plan.matches).toHaveLength(1);
    const ids = [plan.matches[0].fencerA?.id, plan.matches[0].fencerB?.id].sort();
    expect(ids).toEqual(['f1', 'f2']);
    // PV de tirage : emplacements 1 et 2
    expect(Object.values(tableauEmplacements(plan.matches)).sort()).toEqual([1, 2]);
  });

  it('finale jouée : classement final 1, 2 ; tableau terminé', () => {
    const ranking = mkRanking(2);
    const plan = planTableau(ranking, { playAllPositions: true, thirdPlaceMatch: true });
    let seed = 3;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const { updatedMatches, updatedBrackets } = autoFillAllPositions(
      plan.matches,
      [],
      15,
      plan.size,
      ranking,
      { random }
    );
    expect(updatedBrackets).toEqual([]);
    expect(isTableauDone(updatedMatches)).toBe(true);
    const results = calculateFinalResults(updatedMatches, ranking, plan.size);
    expect(results.map(r => r.rank)).toEqual([1, 2]);
    expect(results.map(r => r.eliminatedAt)).toEqual(['Vainqueur', 'Finale']);
    const final = finalRanking({ finalResults: results, poolRanking: ranking });
    expect(final.map(r => r.rank)).toEqual([1, 2]);
    expect(new Set(final.map(r => r.fencer.id))).toEqual(new Set(['f1', 'f2']));
  });

  it('code du match « F », une suite à l’export XML, un match compté', () => {
    const plan = planTableau(mkRanking(2), { playAllPositions: false, thirdPlaceMatch: true });
    expect([...individualMatchCodes(plan.matches).values()]).toEqual(['F']);
    const suites = layoutSuites(individualBracket(plan.matches, []));
    expect(suites).toHaveLength(1);
    expect(suites[0].tableaux.flatMap(t => t.matches.map(m => m.id))).toEqual(['2-0']);
    expect(tableauMatchCount(2, { thirdPlace: true })).toBe(1);
    expect(tableauMatchCount(2, { allPlaces: true })).toBe(1);
  });

  it('arbre PDF : une colonne, la finale', () => {
    const plan = planTableau(mkRanking(2), { playAllPositions: false, thirdPlaceMatch: false });
    const html = generateBracketTreeHTML(plan.matches as never, 'Tableau de 2');
    expect(html).toContain('L1');
    expect(html).toContain('L2');
  });
});
