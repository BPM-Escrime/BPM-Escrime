/**
 * Chronométrage laser (Livret 4 : durée, temps d'opposition 60 % / 50 %, respiration 5 s) — #2313.
 */
import { describe, expect, it } from 'vitest';
import {
  LASER_ASL_FFE_2026_2027 as LA,
  CLASSICAL_FFE_2024_V4_1 as CL,
  canMark,
  divergenceOf,
  timingRulesOf,
  TIMING_PENALTY_ROUNDING_UNCONFIRMED,
  oppositionMs,
  sheetOf,
  type TimeMark,
} from './index';

const T = timingRulesOf(LA.id)!;
const s = (sec: number) => sec * 1000;
const m = (kind: TimeMark['kind'], sec: number, fighters?: number): TimeMark => ({
  timekeeperId: 'T1',
  kind,
  at: s(sec),
  ...(fighters === undefined ? {} : { fighters }),
});
const run = (end: number, ...opp: Array<[number, number, number?]>): TimeMark[] => [
  m('performance_start', 0),
  ...opp.flatMap(([a, b, f]) => [m('opposition_start', a, f ?? 2), m('opposition_stop', b)]),
  m('performance_end', end),
];

describe('profils : chronométrage', () => {
  it('laser : bornes du Livret 4 ; classique : aucun chronométrage', () => {
    expect(T.breathingMs).toBe(5000);
    expect(T.categories.duel).toMatchObject({ minMs: s(120), maxMs: s(240), oppositionRatio: 0.6 });
    expect(T.categories.battle).toMatchObject({
      minMs: s(240),
      maxMs: s(420),
      oppositionRatio: 0.5,
      minFighters: 3,
    });
    expect(T.categories.ensemble).toMatchObject({
      minMs: s(150),
      maxMs: s(210),
      oppositionRatio: null,
    });
    expect(timingRulesOf(CL.id)).toBeNull();
    expect(LA.version).toBe('1');
    expect(TIMING_PENALTY_ROUNDING_UNCONFIRMED).toBe(true);
  });
});

describe('temps d’opposition', () => {
  const duel = T.categories.duel;
  it('respiration de 5 s après chaque action, bornée par la fin de performance', () => {
    expect(oppositionMs(run(100, [10, 20]), T, duel, s(100))).toBe(s(15));
    expect(oppositionMs(run(22, [10, 20]), T, duel, s(100))).toBe(s(12));
  });

  it('actions rapprochées : la respiration ne se compte pas deux fois', () => {
    // [0,10]+5 = [0,15] ; [12,20]+5 = [12,25] → 25 s au total
    expect(oppositionMs(run(100, [0, 10], [12, 20]), T, duel, s(100))).toBe(s(25));
  });

  it('exemple du règlement : performance de 80 s, 48 s d’opposition minimum (60 %)', () => {
    const ok = sheetOf('T1', run(80, [0, 43]), T, 'duel', s(80)); // 43 + 5 = 48 s
    expect(ok.oppositionMs).toBe(s(48));
    expect(ok.oppositionRatio).toBeCloseTo(0.6, 9);
    expect(ok.violations.map(v => v.kind)).not.toContain('opposition_low');
    const low = sheetOf('T1', run(80, [0, 42]), T, 'duel', s(80)); // 47 s
    expect(low.violations.map(v => v.kind)).toContain('opposition_low');
  });

  it('bataille : un échange à moins de 3 combattants ne compte pas', () => {
    const b = T.categories.battle;
    expect(oppositionMs(run(100, [0, 30, 2]), T, b, s(100))).toBe(0);
    expect(oppositionMs(run(100, [0, 30, 3]), T, b, s(100))).toBe(s(35));
    // combattants non renseignés : ne compte pas non plus en bataille
    const noCount = run(100)
      .slice(0, 1)
      .concat([{ timekeeperId: 'T1', kind: 'opposition_start', at: 0 }]);
    expect(oppositionMs(noCount, T, b, s(50))).toBe(0);
  });

  it('duel : combattants non relevés comptent (2 par défaut) ; bataille : jamais', () => {
    const noF = (a: number, b: number): TimeMark[] => [
      m('performance_start', 0),
      { timekeeperId: 'T1', kind: 'opposition_start', at: s(a) },
      m('opposition_stop', b),
      m('performance_end', 100),
    ];
    expect(oppositionMs(noF(0, 10), T, T.categories.duel, s(100))).toBe(s(15));
    expect(oppositionMs(noF(0, 10), T, T.categories.battle, s(100))).toBe(0);
  });

  it('opposition en cours : comptée jusqu’à maintenant ; avant le début : zéro', () => {
    const open = [m('performance_start', 0), m('opposition_start', 10, 2)];
    expect(oppositionMs(open, T, T.categories.duel, s(40))).toBe(s(30));
    expect(oppositionMs([], T, T.categories.duel, s(40))).toBe(0);
  });
});

describe('contrôles et propositions (jamais de déduction)', () => {
  it('durée dans les bornes et opposition suffisante : rien à proposer', () => {
    const r = sheetOf('T1', run(180, [0, 120]), T, 'duel', s(200));
    expect(r.violations).toEqual([]);
    expect(r.proposals).toEqual([]);
  });

  it('durée trop longue : une proposition d’un point par tranche de 10 s', () => {
    const r = sheetOf('T1', run(265, [0, 250]), T, 'duel', s(300)); // 25 s de trop
    expect(r.violations[0]).toEqual({ kind: 'duration_long', deviationMs: s(25) });
    expect(r.proposals).toEqual([
      { decisionId: 'time:duration_long:T1', points: 2, violation: 'duration_long' },
    ]);
  });

  it('durée trop courte (duel < 2 min)', () => {
    const r = sheetOf('T1', run(100, [0, 95]), T, 'duel', s(100));
    expect(r.violations.map(v => v.kind)).toEqual(['duration_short']);
    expect(r.proposals[0].points).toBe(2);
  });

  it('opposition manquante : un point par 5 % de la durée', () => {
    // 100 s, 40 s d'opposition (35 + 5) → 40 % au lieu de 60 % : 20 points de % → 4
    const r = sheetOf('T1', run(150, [0, 55]), T, 'duel', s(150)); // 60 s sur 150 = 40 %
    const v = r.violations.find(x => x.kind === 'opposition_low');
    expect(v).toBeDefined();
    expect(r.proposals.find(p => p.violation === 'opposition_low')?.points).toBe(4);
  });

  it('mouvement d’ensemble : aucune exigence d’opposition', () => {
    const r = sheetOf('T1', run(180), T, 'ensemble', s(180));
    expect(r.violations).toEqual([]);
  });

  it('performance en cours : durée provisoire, aucun contrôle encore', () => {
    const r = sheetOf('T1', [m('performance_start', 0)], T, 'duel', s(30));
    expect(r.state).toBe('running');
    expect(r.durationMs).toBe(s(30));
    expect(r.violations).toEqual([]);
  });

  it('plusieurs chronométreurs : relevés distincts, écart exposé', () => {
    const a = sheetOf('T1', run(180, [0, 100]), T, 'duel', s(200));
    const b = sheetOf('T2', run(183, [0, 98]), T, 'duel', s(200));
    expect(divergenceOf([a, b])).toEqual({ durationMs: s(3), oppositionMs: s(2) });
    expect(divergenceOf([a])).toBeNull();
  });
});

describe('séquence des relevés', () => {
  it('début une fois, fin après début, opposition ouverte puis fermée', () => {
    expect(canMark([], 'performance_start')).toBe(true);
    expect(canMark([], 'performance_end')).toBe(false);
    expect(canMark([], 'opposition_start')).toBe(false);
    const started = [m('performance_start', 0)];
    expect(canMark(started, 'performance_start')).toBe(false);
    expect(canMark(started, 'opposition_start')).toBe(true);
    expect(canMark(started, 'opposition_stop')).toBe(false);
    const inOpp = [...started, m('opposition_start', 5, 2)];
    expect(canMark(inOpp, 'opposition_start')).toBe(false);
    expect(canMark(inOpp, 'opposition_stop')).toBe(true);
    expect(canMark(inOpp, 'performance_end')).toBe(false);
    const ended = [...started, m('performance_end', 100)];
    expect(canMark(ended, 'performance_end')).toBe(false);
    expect(canMark(ended, 'opposition_start')).toBe(false);
  });
});
