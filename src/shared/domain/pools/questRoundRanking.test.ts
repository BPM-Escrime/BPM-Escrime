/**
 * Classement du Tour Quest (formule Quest, livret 2 ASL 2026-2027, VIII.5, #2370)
 * Licensed under GPL-3.0
 */
import { describe, it, expect } from 'vitest';
import { type Fencer, FencerStatus, Gender, type Match, MatchStatus, type Pool } from '../../types';
import { calculatePoolRankingQuest, calculateQuestRoundRanking } from './poolRanking';

const fencer = (id: string, ranking?: number): Fencer => ({
  id,
  ref: 0,
  lastName: id.toUpperCase(),
  firstName: 'Test',
  gender: Gender.MALE,
  nationality: 'FRA',
  status: FencerStatus.CHECKED_IN,
  ranking,
  createdAt: new Date(),
  updatedAt: new Date(),
});

const match = (id: string, a: Fencer, b: Fencer, sa: number, sb: number): Match => ({
  id,
  number: 1,
  fencerA: a,
  fencerB: b,
  scoreA: {
    value: sa,
    isVictory: sa > sb,
    isAbstention: false,
    isExclusion: false,
    isForfait: false,
  },
  scoreB: {
    value: sb,
    isVictory: sb > sa,
    isAbstention: false,
    isExclusion: false,
    isForfait: false,
  },
  maxScore: 15,
  status: MatchStatus.FINISHED,
  createdAt: new Date(),
  updatedAt: new Date(),
});

const pool = (fencers: Fencer[], matches: Match[]): Pool => ({
  id: 'q',
  number: 1,
  phaseId: 'quest',
  fencers,
  matches,
  referees: [],
  isComplete: true,
  hasError: false,
  ranking: [],
  createdAt: new Date(),
  updatedAt: new Date(),
});

describe('calculateQuestRoundRanking (VIII.5)', () => {
  it('somme des points Quest avant le taux de victoires', () => {
    // A : 1 V (écart 12 → 4 pts) sur 2 combats. B : 2 V (écart 1 → 1 pt chacune) sur 2.
    const a = fencer('a');
    const b = fencer('b');
    const c = fencer('c');
    const d = fencer('d');
    const p = pool(
      [a, b, c, d],
      [
        match('m1', a, c, 15, 3),
        match('m2', a, b, 14, 15),
        match('m3', b, d, 15, 14),
        match('m4', c, d, 10, 9),
      ]
    );
    // ASL Compétition (IX.5) : B devant (2 V)
    expect(calculatePoolRankingQuest(p)[0].fencer.id).toBe('b');
    // Formule Quest (VIII.5) : A devant (4 pts contre 2)
    const ranking = calculateQuestRoundRanking(p);
    expect(ranking.map(r => r.fencer.id).slice(0, 2)).toEqual(['a', 'b']);
    expect(ranking[0].questPoints).toBe(4);
    expect(ranking[0].rank).toBe(1);
  });

  it('à points égaux : nombre de victoires, puis cotation la plus haute', () => {
    // A : 4 pts en 1 V (V4). B : 4 pts en 2 V (V2 + V2). C : 4 pts en 2 V (V3 + V1).
    const a = fencer('a');
    const b = fencer('b');
    const c = fencer('c');
    const x = fencer('x');
    const p = pool(
      [a, b, c, x],
      [
        match('m1', a, x, 15, 2), // A V4
        match('m2', b, x, 15, 10), // B V2
        match('m3', b, a, 15, 10), // B V2
        match('m4', c, x, 15, 6), // C V3
        match('m5', c, a, 15, 14), // C V1
        match('m6', x, a, 15, 14), // X V1 (1 pt)
      ]
    );
    const ids = calculateQuestRoundRanking(p).map(r => r.fencer.id);
    // B et C : 4 pts, 2 V ; C a une V3, B aucune → C devant. A : 4 pts, 1 V.
    expect(ids.slice(0, 3)).toEqual(['c', 'b', 'a']);
  });

  it('à égalité parfaite : moins de cartons, puis classement initial', () => {
    const a = fencer('a', 2);
    const b = fencer('b', 1);
    const c = fencer('c');
    const d = fencer('d');
    const p = pool([a, b, c, d], [match('m1', a, c, 15, 3), match('m2', b, d, 15, 3)]);
    expect(
      calculateQuestRoundRanking(p)
        .map(r => r.fencer.id)
        .slice(0, 2)
    ).toEqual(['b', 'a']);
    expect(
      calculateQuestRoundRanking(p, { b: 1 })
        .map(r => r.fencer.id)
        .slice(0, 2)
    ).toEqual(['a', 'b']);
  });
});
