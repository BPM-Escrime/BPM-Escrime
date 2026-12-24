/**
 * Exercice de feuille de poule de l'arbitre en formation (#2500, docs/adr/0115)
 */
import { describe, expect, it } from 'vitest';
import { FencerStatus, MatchStatus, type Fencer, type Match, type Score } from '../../types';
import { checkSheetExercise, type SheetAnswers } from './sheetExercise';

const fencer = (id: string, status = FencerStatus.CHECKED_IN) =>
  ({ id, ref: 0, lastName: id, firstName: id, status, ranking: 0 }) as unknown as Fencer;
const score = (value: number, isVictory: boolean, extra: Partial<Score> = {}): Score => ({
  value,
  isVictory,
  isAbstention: false,
  isExclusion: false,
  isForfait: false,
  ...extra,
});
const match = (a: Fencer, b: Fencer, scoreA: Score, scoreB: Score) =>
  ({
    id: `${a.id}${b.id}`,
    fencerA: a,
    fencerB: b,
    scoreA,
    scoreB,
    maxScore: 5,
    status: MatchStatus.FINISHED,
  }) as unknown as Match;

const [a, b, c] = ['a', 'b', 'c'].map(id => fencer(id));
// a bat b 5-3, a bat c 4-2 (sous le maximum), b bat c 5-1
const matches = [
  match(a, b, score(5, true), score(3, false)),
  match(a, c, score(4, true), score(2, false)),
  match(b, c, score(5, true), score(1, false)),
];
const stats = (v: string, td: string, tr: string, ind: string, rank: string) => ({
  v,
  td,
  tr,
  ind,
  rank,
});
const right: SheetAnswers = {
  cells: { 'a:b': 'V', 'b:a': '3', 'a:c': 'w4', 'c:a': '2', 'b:c': 'V5', 'c:b': '1' },
  stats: {
    a: stats('2', '9', '5', '+4', '1'),
    b: stats('1', '8', '6', '2', '2'),
    c: stats('0', '3', '9', '−6', '3'),
  },
};

describe('checkSheetExercise', () => {
  it('feuille juste : aucune case fausse', () => {
    expect(checkSheetExercise([a, b, c], matches, false, right)).toEqual([]);
  });

  it('victoire sous le maximum notée W : « V » refusé, et « W5 » au maximum aussi', () => {
    const answers = { ...right, cells: { ...right.cells, 'a:c': 'V', 'a:b': 'W5' } };
    expect(checkSheetExercise([a, b, c], matches, false, answers).sort()).toEqual([
      'c:a:b',
      'c:a:c',
    ]);
  });

  it('case vide ou fausse signalée, sans la réponse', () => {
    const answers = { cells: right.cells, stats: { ...right.stats, a: { v: '1' } } };
    expect(checkSheetExercise([a, b, c], matches, false, answers).sort()).toEqual(
      ['v', 'td', 'tr', 'ind', 'rank'].map(f => `s:a:${f}`).sort()
    );
  });

  it('ex æquo : même rang attendu', () => {
    const cycle = [
      match(a, b, score(5, true), score(3, false)),
      match(b, c, score(5, true), score(3, false)),
      match(c, a, score(5, true), score(3, false)),
    ];
    const wrong = checkSheetExercise([a, b, c], cycle, false, {
      stats: Object.fromEntries(['a', 'b', 'c'].map(id => [id, stats('1', '8', '8', '0', '1')])),
    });
    expect(wrong.filter(k => k.startsWith('s:'))).toEqual([]);
  });

  it('match sans résultat joué et tireur retiré : cases non notées', () => {
    const out = fencer('c', FencerStatus.ABANDONED);
    const played = [
      matches[0],
      match(a, out, score(0, true), score(0, false, { isAbstention: true })),
      match(b, out, score(0, true), score(0, false, { isAbstention: true })),
    ];
    const wrong = checkSheetExercise([a, b, out], played, false, {});
    expect(wrong.some(k => k.startsWith('s:c:') || k.startsWith('c:c:'))).toBe(false);
    expect(wrong).not.toContain('c:a:c');
    expect(wrong).toContain('c:a:b');
  });

  it.each(['isExclusion', 'isForfait'] as const)(
    'match %s : ses cases ne sont pas notées',
    flag => {
      const voided = match(a, b, score(5, true), score(0, false, { [flag]: true }));
      const wrong = checkSheetExercise([a, b], [voided], false, {});
      expect(wrong.filter(k => k.startsWith('c:'))).toEqual([]);
    }
  );

  it('Sabre Laser : rang du classement Quest, différent du classement classique', () => {
    const laser = [
      match(a, b, score(15, true), score(3, false)),
      match(b, c, score(15, true), score(4, false)),
      match(c, a, score(15, true), score(0, false)),
    ];
    const ranks = (r: [string, string, string]) => ({
      stats: { a: { rank: r[0] }, b: { rank: r[1] }, c: { rank: r[2] } },
    });
    const wrongRanks = (isLaser: boolean, r: [string, string, string]) =>
      checkSheetExercise([a, b, c], laser, isLaser, ranks(r)).filter(k => k.endsWith(':rank'));
    expect(wrongRanks(true, ['2', '3', '1'])).toEqual([]);
    expect(wrongRanks(false, ['3', '2', '1'])).toEqual([]);
    expect(wrongRanks(true, ['3', '2', '1'])).toEqual(['s:a:rank', 's:b:rank']);
  });
});
