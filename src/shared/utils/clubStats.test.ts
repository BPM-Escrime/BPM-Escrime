import { describe, it, expect } from 'vitest';
import type { ClubBout } from '../types/club';
import {
  computeHeadToHead,
  computeLeaderboard,
  computeMemberStats,
  isIsoDate,
  localIsoDate,
  periodOf,
  statsByPeriod,
  winnerFromScore,
} from './clubStats';

let n = 0;
const bout = (
  a: string,
  b: string,
  sa: number,
  sb: number,
  date = '2026-11-16',
  extra: Partial<ClubBout> = {}
): ClubBout => ({
  id: `b${++n}`,
  sessionId: `s-${date}`,
  date,
  memberAId: a,
  memberBId: b,
  scoreA: sa,
  scoreB: sb,
  maxScore: 5,
  winnerId: winnerFromScore(a, b, sa, sb),
  status: 'finished',
  entryMode: 'master',
  createdAt: date,
  updatedAt: date,
  ...extra,
});

describe('Mode Club : périodes (#1872)', () => {
  it('valide les dates ISO', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('16/11/2026')).toBe(false);
    expect(isIsoDate(undefined)).toBe(false);
  });

  it('jour, mois, trimestre, année', () => {
    expect(periodOf('2026-11-16', 'day')).toMatchObject({ from: '2026-11-16', to: '2026-11-16' });
    expect(periodOf('2028-02-10', 'month')).toMatchObject({
      from: '2028-02-01',
      to: '2028-02-29',
      key: '2028-02',
    });
    expect(periodOf('2026-11-16', 'quarter')).toMatchObject({
      from: '2026-10-01',
      to: '2026-12-31',
      key: '2026-T4',
    });
    expect(periodOf('2026-01-01', 'quarter').key).toBe('2026-T1');
    expect(periodOf('2026-06-30', 'year')).toMatchObject({ from: '2026-01-01', to: '2026-12-31' });
  });

  it('saison sportive septembre → août', () => {
    expect(periodOf('2026-11-16', 'season')).toMatchObject({
      from: '2026-09-01',
      to: '2027-08-31',
      key: '2026-2027',
    });
    expect(periodOf('2027-08-31', 'season').key).toBe('2026-2027');
    expect(periodOf('2026-08-31', 'season').key).toBe('2025-2026');
  });

  it('rejette une date invalide', () => {
    expect(() => periodOf('nope', 'day')).toThrow();
  });
});

describe('Mode Club : statistiques (#1872)', () => {
  const bouts = [
    bout('alice', 'bob', 5, 3),
    bout('bob', 'alice', 5, 2),
    bout('alice', 'carl', 5, 1, '2026-12-02'),
    bout('alice', 'carl', 4, 4, '2027-01-10'),
    bout('alice', 'bob', 0, 0, '2026-11-16', { status: 'cancelled', winnerId: null }),
  ];

  it('V/D/nul, touches, indice, séances', () => {
    expect(computeMemberStats('alice', bouts)).toEqual({
      memberId: 'alice',
      bouts: 4,
      victories: 2,
      defeats: 1,
      draws: 1,
      winRate: 0.5,
      touchesScored: 16,
      touchesReceived: 13,
      indice: 3,
      sessions: 3,
      zonesScored: { A: 0, B: 0, C: 0 },
      zonesReceived: { A: 0, B: 0, C: 0 },
      corpsScored: { B: 0, A: 0, M: 0, J: 0, C: 0, P: 0, T: 0, R: 0, H: 0 },
      corpsReceived: { B: 0, A: 0, M: 0, J: 0, C: 0, P: 0, T: 0, R: 0, H: 0 },
      salves: 0,
      salveBouts: 0,
      cards: { B: 0, J: 0, R: 0, N: 0, P: 0 },
      cardBouts: 0,
      avgDurationSeconds: 0,
      durationBouts: 0,
    });
  });

  it('durée moyenne : combats terminés chronométrés seulement', () => {
    const timed = [
      bout('alice', 'bob', 5, 3, '2026-11-16', { duration: 90 }),
      bout('bob', 'alice', 5, 2, '2026-11-16', { duration: 151 }),
      bout('alice', 'carl', 5, 1, '2026-11-16'),
      bout('alice', 'bob', 5, 0, '2026-11-16', { status: 'cancelled', duration: 999 }),
    ];
    expect(computeMemberStats('alice', timed)).toMatchObject({
      avgDurationSeconds: 121,
      durationBouts: 2,
    });
    expect(computeMemberStats('carl', timed)).toMatchObject({
      avgDurationSeconds: 0,
      durationBouts: 0,
    });
  });

  it('membre sans combat : zéros', () => {
    expect(computeMemberStats('zoe', bouts)).toMatchObject({ bouts: 0, winRate: 0 });
  });

  it('vainqueur explicite prime sur le score', () => {
    const b = bout('alice', 'bob', 4, 4, '2026-11-16', { winnerId: 'bob' });
    expect(computeMemberStats('bob', [b])).toMatchObject({ victories: 1, draws: 0 });
  });

  it('classement : % victoires puis indice', () => {
    expect(computeLeaderboard(bouts).map(s => s.memberId)).toEqual(['alice', 'bob', 'carl']);
  });

  it('face-à-face trié par nombre de combats', () => {
    expect(computeHeadToHead('alice', bouts)).toEqual([
      {
        opponentId: 'bob',
        bouts: 2,
        victories: 1,
        defeats: 1,
        draws: 0,
        touchesScored: 7,
        touchesReceived: 8,
      },
      {
        opponentId: 'carl',
        bouts: 2,
        victories: 1,
        defeats: 0,
        draws: 1,
        touchesScored: 9,
        touchesReceived: 5,
      },
    ]);
  });

  it('progression par trimestre, chronologique', () => {
    const p = statsByPeriod('alice', bouts, 'quarter');
    expect(p.map(x => x.period.key)).toEqual(['2026-T4', '2027-T1']);
    expect(p[0].stats.bouts).toBe(3);
    expect(p[1].stats.draws).toBe(1);
  });

  it('progression par saison : un seul groupe', () => {
    expect(statsByPeriod('alice', bouts, 'season').map(x => x.period.key)).toEqual(['2026-2027']);
  });

  it('winnerFromScore', () => {
    expect(winnerFromScore('a', 'b', 5, 2)).toBe('a');
    expect(winnerFromScore('a', 'b', 1, 2)).toBe('b');
    expect(winnerFromScore('a', 'b', 3, 3)).toBeNull();
  });
});

describe('Mode Club : zones de touche Sabre Laser (docs/adr/0031)', () => {
  it('portées et reçues par zone, côté A ou B, zones inconnues et autres lettres ignorées', () => {
    const bouts = [
      bout('alice', 'bob', 9, 6, '2026-11-16', { zonesA: 'ACB', zonesB: 'BB' }),
      bout('bob', 'alice', 5, 2, '2026-11-16', { zonesA: 'C', zonesB: 'AXA' }),
      bout('alice', 'carl', 5, 1),
      bout('alice', 'bob', 0, 0, '2026-11-16', { status: 'cancelled', zonesA: 'CCC' }),
    ];
    const s = computeMemberStats('alice', bouts);
    expect(s.zonesScored).toEqual({ A: 3, B: 1, C: 1 });
    expect(s.zonesReceived).toEqual({ A: 0, B: 2, C: 1 });
    expect(computeMemberStats('bob', bouts).zonesReceived).toEqual({ A: 3, B: 1, C: 1 });
  });
});

describe('Mode Club : zones du corps (docs/adr/0055)', () => {
  it('touches portées / reçues par zone du corps, côté A ou B, indépendantes du score', () => {
    const bouts = [
      bout('alice', 'bob', 9, 6, '2026-11-16', { corpsA: 'BJB', corpsB: 'T' }),
      bout('bob', 'alice', 5, 2, '2026-11-16', { corpsA: 'M', corpsB: 'XJ' }),
      bout('alice', 'carl', 5, 1),
      bout('alice', 'bob', 0, 0, '2026-11-16', { status: 'cancelled', corpsA: 'JJJ' }),
    ];
    const s = computeMemberStats('alice', bouts);
    // alice : portées B2 J2 (A 'BJB', puis B 'XJ'), reçues T1 M1
    expect(s.corpsScored).toMatchObject({ B: 2, J: 2, M: 0 });
    expect(s.corpsReceived).toMatchObject({ T: 1, M: 1, J: 0 });
    expect(computeMemberStats('bob', bouts).corpsScored).toMatchObject({ T: 1, M: 1 });
  });
});

describe('Mode Club : salves (docs/adr/0056)', () => {
  it('salves du membre côté A ou B, combats comptés seulement, score inchangé', () => {
    const bouts = [
      bout('alice', 'bob', 9, 6, '2026-11-16', { salvesA: 3, salvesB: 1 }),
      bout('bob', 'alice', 5, 2, '2026-11-17', { salvesA: 0, salvesB: 2 }),
      bout('alice', 'carl', 5, 1),
      bout('alice', 'bob', 0, 0, '2026-11-16', { status: 'cancelled', salvesA: 7 }),
    ];
    const s = computeMemberStats('alice', bouts);
    expect(s).toMatchObject({ salves: 5, salveBouts: 2, bouts: 3, touchesScored: 16 });
    expect(computeMemberStats('bob', bouts)).toMatchObject({ salves: 1, salveBouts: 2 });
    expect(computeMemberStats('carl', bouts)).toMatchObject({ salves: 0, salveBouts: 0 });
  });
});

describe('Mode Club : salves sans effet sur le bilan (docs/adr/0056)', () => {
  it('victoires, défaites, indice et touches identiques avec ou sans salves', () => {
    const plain = [bout('alice', 'bob', 5, 3), bout('bob', 'alice', 5, 1)];
    const withSalves = [
      bout('alice', 'bob', 5, 3, '2026-11-16', { salvesA: 0, salvesB: 9 }),
      bout('bob', 'alice', 5, 1, '2026-11-16', { salvesA: 4, salvesB: 7 }),
    ];
    const pick = ({ salves: _s, salveBouts: _b, ...rest }: ReturnType<typeof computeMemberStats>) =>
      rest;
    for (const id of ['alice', 'bob']) {
      expect(pick(computeMemberStats(id, withSalves))).toEqual(pick(computeMemberStats(id, plain)));
    }
  });
});

describe('localIsoDate (docs/adr/0057)', () => {
  it('jour local, quel que soit le fuseau du poste', () => {
    expect(localIsoDate(new Date(2026, 11, 2, 0, 30))).toBe('2026-12-02');
    expect(localIsoDate(new Date(2026, 11, 2, 23, 59))).toBe('2026-12-02');
    expect(localIsoDate(new Date(2026, 0, 5, 12))).toBe('2026-01-05');
  });
});

describe('Mode Club : cartons (docs/adr/0094)', () => {
  it('cartons du membre côté A ou B, combats relevés seulement, score inchangé', () => {
    const bouts = [
      bout('alice', 'bob', 9, 6, '2026-11-16', { cardsA: 'JJ', cardsB: 'R' }),
      bout('bob', 'alice', 5, 2, '2026-11-17', { cardsA: '', cardsB: 'BP' }),
      bout('alice', 'carl', 5, 1),
      bout('alice', 'bob', 0, 0, '2026-11-16', { status: 'cancelled', cardsA: 'NNN' }),
    ];
    const s = computeMemberStats('alice', bouts);
    expect(s).toMatchObject({ cardBouts: 2, bouts: 3, touchesScored: 16 });
    expect(s.cards).toEqual({ B: 1, J: 2, R: 0, N: 0, P: 1 });
    const bob = computeMemberStats('bob', bouts);
    expect(bob.cardBouts).toBe(2);
    expect(bob.cards).toEqual({ B: 0, J: 0, R: 1, N: 0, P: 0 });
    expect(computeMemberStats('carl', bouts).cardBouts).toBe(0);
  });
});
