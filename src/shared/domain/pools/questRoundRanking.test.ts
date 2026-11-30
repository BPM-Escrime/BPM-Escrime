/**
 * Classement du Tour Quest (formule Quest, livret 2 ASL 2026-2027, VIII.5, #2370)
 * Licensed under GPL-3.0
 */
import { describe, it, expect } from 'vitest';
import { type Fencer, FencerStatus, Gender, type Match, MatchStatus, type Pool } from '../../types';
import {
  calculatePoolRanking,
  calculatePoolRankingQuest,
  calculateQuestRoundRanking,
} from './poolRanking';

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

describe('Tour Quest : exclu (Livret 2 ASL VIII.7, docs/adr/0052)', () => {
  // A bat X (exclu) 15-3 (4 pts), B bat C 15-14 (1 pt), A perd contre B 14-15 ; X bat B 15-10
  const setup = () => {
    const a = fencer('a', 1);
    const b = fencer('b', 2);
    const c = fencer('c', 3);
    const x = { ...fencer('x', 4), status: FencerStatus.EXCLUDED };
    const p = pool(
      [a, b, c, x],
      [
        match('m1', a, x, 15, 3),
        match('m2', b, c, 15, 14),
        match('m3', a, b, 14, 15),
        match('m4', x, b, 15, 10),
      ]
    );
    return { p };
  };
  const row = (r: ReturnType<typeof calculateQuestRoundRanking>, id: string) =>
    r.find(x => x.fencer.id === id)!;

  it('réglage posé : points, victoire, cotation et touches gardés contre l’exclu, exclu dernier', () => {
    const r = calculateQuestRoundRanking(setup().p, {}, { excludedKeepsPoints: true });
    expect(row(r, 'a')).toMatchObject({
      questPoints: 4,
      victories: 1,
      defeats: 1,
      matchesPlayed: 2,
      questVictories4: 1,
      touchesScored: 29,
      touchesReceived: 18,
    });
    // B : défaite contre X comptée (match disputé)
    expect(row(r, 'b')).toMatchObject({ victories: 2, defeats: 1, matchesPlayed: 3 });
    expect(r[0].fencer.id).toBe('a');
    expect(r[r.length - 1].fencer.id).toBe('x');
  });

  it('réglage absent (épreuve d’avant) : matchs de l’exclu annulés, comme avant', () => {
    const r = calculateQuestRoundRanking(setup().p);
    expect(row(r, 'a')).toMatchObject({ questPoints: 0, victories: 0, matchesPlayed: 1 });
    expect(row(r, 'b')).toMatchObject({ victories: 2, defeats: 0, matchesPlayed: 2 });
    expect(r[r.length - 1].fencer.id).toBe('x');
  });

  it('match annulé (sans score) contre l’exclu : ignoré même avec le réglage', () => {
    const { p } = setup();
    const cancelled = match('m5', p.fencers[2], p.fencers[3], 0, 0);
    cancelled.scoreA = { ...cancelled.scoreA!, value: null as never };
    cancelled.scoreB = { ...cancelled.scoreB!, value: null as never, isExclusion: true };
    const r = calculateQuestRoundRanking(
      { ...p, matches: [...p.matches, cancelled] },
      {},
      { excludedKeepsPoints: true }
    );
    expect(row(r, 'c')).toMatchObject({ victories: 0, matchesPlayed: 1 });
  });

  it('poule ASL Compétition (calculatePoolRankingQuest) : inchangée, matchs de l’exclu annulés', () => {
    const r = calculatePoolRankingQuest(setup().p);
    expect(row(r, 'a')).toMatchObject({ questPoints: 0, victories: 0, matchesPlayed: 1 });
  });

  it('poule des armes FIE (calculatePoolRanking) : inchangée, matchs de l’exclu annulés', () => {
    const r = calculatePoolRanking(setup().p);
    expect(row(r, 'a')).toMatchObject({ victories: 0, matchesPlayed: 1 });
  });

  it('adversaire en forfait ou abandon : règle inchangée avec le réglage (match annulé ignoré, disputé gardé)', () => {
    for (const status of [FencerStatus.FORFAIT, FencerStatus.ABANDONED]) {
      const { p } = setup();
      const quitter = { ...p.fencers[2], status };
      const cancelled = match('m6', p.fencers[0], quitter, 0, 0);
      cancelled.scoreA = { ...cancelled.scoreA!, value: null as never };
      cancelled.scoreB = { ...cancelled.scoreB!, value: null as never, isForfait: true };
      const withFlag = { ...p, matches: [...p.matches, cancelled] };
      const on = calculateQuestRoundRanking(withFlag, {}, { excludedKeepsPoints: true });
      const off = calculateQuestRoundRanking(withFlag);
      // A : le match annulé contre le forfait/abandon ne compte ni avec ni sans le réglage
      expect(row(on, 'a').matchesPlayed).toBe(2);
      expect(row(off, 'a').matchesPlayed).toBe(1);
    }
  });
});
