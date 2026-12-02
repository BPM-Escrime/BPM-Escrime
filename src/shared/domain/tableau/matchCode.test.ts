/**
 * Code court d'un match de tableau (#2476) : tours, numérotation, 128 et plus, lettres de suite
 * identiques à l'export XML (docs/adr/0046), stabilité au fil des résultats, saisie normalisée
 */
import { describe, expect, it } from 'vitest';
import type { PoolRanking } from '../../types';
import { autoFillAllPositions, planTableau } from './tableauCalculations';
import type { ConsolationBracket, TableauMatch } from './tableauTypes';
import { individualBracket, layoutSuites } from '../../utils/xmlTableauSuites';
import {
  findByMatchCode,
  individualMatchCodes,
  isWellFormedMatchCode,
  matchCode,
  normalizeMatchCode,
  roundCode,
} from './matchCode';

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

function play(n: number, opts: { allPlaces: boolean; thirdPlace: boolean; placesUpTo?: number }) {
  const ranking = mkRanking(n);
  const { size, matches } = planTableau(ranking, {
    playAllPositions: opts.allPlaces,
    thirdPlaceMatch: opts.thirdPlace,
  });
  let seed = 11;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const done = autoFillAllPositions(
    matches,
    [],
    15,
    size,
    ranking,
    { random },
    opts.allPlaces ? opts.placesUpTo : 0
  );
  return { size, drawn: matches, ...done };
}

/** Lettre de suite de chaque match dans l'export XML */
function xmlLetters(main: TableauMatch[], brackets: ConsolationBracket[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const s of layoutSuites(individualBracket(main, brackets)))
    for (const t of s.tableaux)
      for (const m of t.matches) out.set(m.id, s.id.slice('SuiteTab_'.length));
  return out;
}

const prefixOf = (code: string) => code.match(/^([A-Z]*?)(F|[DQHST]\d+|\d+M\d+)$/)?.[1] || 'A';

describe('code du tour et du match', () => {
  it('lettre par taille, 128 et plus : taille + M', () => {
    expect([2, 4, 8, 16, 32, 64, 128, 256].map(roundCode)).toEqual([
      'F',
      'D',
      'Q',
      'H',
      'S',
      'T',
      '128M',
      '256M',
    ]);
  });

  it('rang = position + 1, finale sans rang, suite collée devant', () => {
    expect(matchCode('', 2, 0)).toBe('F');
    expect(matchCode('', 4, 1)).toBe('D2');
    expect(matchCode('', 8, 2)).toBe('Q3');
    expect(matchCode('C', 4, 0)).toBe('CD1');
    expect(matchCode('B', 2, 0)).toBe('BF');
    expect(matchCode('', 128, 0)).toBe('128M1');
    expect(matchCode('B', 128, 4)).toBe('B128M5');
  });
});

describe('tableau principal', () => {
  it('32 tireurs, petite finale : S1…S16, H1…H8, Q1…Q4, D1, D2, F, petite finale BF', () => {
    const { drawn } = play(32, { allPlaces: false, thirdPlace: true });
    const codes = individualMatchCodes(drawn);
    const byRound = (r: number) =>
      drawn
        .filter(m => m.round === r)
        .sort((a, b) => a.position - b.position)
        .map(m => codes.get(m.id));
    expect(byRound(32)).toEqual(Array.from({ length: 16 }, (_, i) => `S${i + 1}`));
    expect(byRound(8)).toEqual(['Q1', 'Q2', 'Q3', 'Q4']);
    expect(byRound(4)).toEqual(['D1', 'D2']);
    expect(byRound(2)).toEqual(['F']);
    expect(byRound(3)).toEqual(['BF']);
  });

  it('exempts : numéro de la case, pas de décalage', () => {
    const { drawn } = play(11, { allPlaces: false, thirdPlace: false });
    const codes = individualMatchCodes(drawn);
    expect(drawn.filter(m => m.round === 16).map(m => codes.get(m.id))).toEqual(
      Array.from({ length: 8 }, (_, i) => `H${i + 1}`)
    );
  });

  it('tableau de 128 : 128M1…128M64', () => {
    const { drawn } = play(128, { allPlaces: false, thirdPlace: false });
    const codes = individualMatchCodes(drawn);
    const first = drawn.filter(m => m.round === 128).map(m => codes.get(m.id));
    expect(first[0]).toBe('128M1');
    expect(first[63]).toBe('128M64');
    expect(new Set(codes.values()).size).toBe(codes.size);
  });
});

describe('toutes les places : lettres de l’export XML, codes stables', () => {
  const cases = [
    { n: 8, placesUpTo: undefined },
    { n: 16, placesUpTo: undefined },
    { n: 27, placesUpTo: undefined },
    { n: 40, placesUpTo: undefined },
    { n: 64, placesUpTo: undefined },
    { n: 64, placesUpTo: 16 },
    { n: 27, placesUpTo: 8 },
  ];
  for (const { n, placesUpTo } of cases) {
    it(`${n} tireurs${placesUpTo ? `, places jusqu’à ${placesUpTo}` : ''}`, () => {
      const opts = { allPlaces: true, placesUpTo };
      const { drawn, updatedMatches, updatedBrackets } = play(n, { ...opts, thirdPlace: true });
      const final = individualMatchCodes(updatedMatches, updatedBrackets, opts);
      // Lettres : celles de l'export XML, pour chaque match écrit
      const xml = xmlLetters(updatedMatches, updatedBrackets);
      for (const [id, letter] of xml) expect(prefixOf(final.get(id)!), id).toBe(letter);
      // Uniques dans l'épreuve
      expect(new Set(final.values()).size).toBe(final.size);
      // Stables : déjà calculés au tirage, avant tout résultat et tout tableau de classement
      const atDraw = individualMatchCodes(drawn, [], opts);
      for (const [id, code] of atDraw) expect(final.get(id)).toBe(code);
      // Tableaux de classement créés en cours de route : mêmes codes qu'à la fin
      const partial = individualMatchCodes(updatedMatches, updatedBrackets.slice(0, 1), opts);
      for (const [id, code] of partial) expect(final.get(id)).toBe(code);
    });
  }

  it('16 tireurs : 3e place en suite H (HF), demi 5-8 en F (FD1)', () => {
    const opts = { allPlaces: true };
    const { updatedMatches, updatedBrackets } = play(16, { ...opts, thirdPlace: true });
    const codes = individualMatchCodes(updatedMatches, updatedBrackets, opts);
    expect(codes.get('3-0')).toBe('HF');
    expect(codes.get('cons-8-4-0')).toBe('FD1');
    expect(codes.get('cons-16-8-0')).toBe('BQ1');
  });
});

describe('saisie', () => {
  it('normalisée : casse, espaces, points, tirets', () => {
    expect(normalizeMatchCode('c.d1')).toBe('CD1');
    expect(normalizeMatchCode(' C D1 ')).toBe('CD1');
    expect(normalizeMatchCode('c-d1')).toBe('CD1');
    expect(normalizeMatchCode('128m1')).toBe('128M1');
  });

  it('bien formé', () => {
    for (const c of ['F', 'D1', 'Q3', 'H8', 'S16', 'T32', 'BF', 'CD1', 'DD1', '128M1', 'B128M5'])
      expect(isWellFormedMatchCode(c), c).toBe(true);
    for (const c of ['', 'D', 'D0', 'Q', 'X1', '1281', 'FF1', '128', 'M1', 'ABCD1'])
      expect(isWellFormedMatchCode(c), c).toBe(false);
  });

  it('recherche : trouvé, inconnu, mal formé', () => {
    const items = [
      { id: 'a', code: 'Q3' },
      { id: 'b', code: 'CD1' },
    ];
    const codeOf = (i: { code: string }) => i.code;
    expect(findByMatchCode('q3', items, codeOf)).toEqual({
      kind: 'found',
      code: 'Q3',
      item: items[0],
    });
    expect(findByMatchCode('c.d1', items, codeOf)).toMatchObject({ kind: 'found', item: items[1] });
    expect(findByMatchCode('Q4', items, codeOf)).toEqual({ kind: 'unknown', code: 'Q4' });
    expect(findByMatchCode('zz', items, codeOf)).toEqual({ kind: 'malformed', code: 'ZZ' });
  });
});
