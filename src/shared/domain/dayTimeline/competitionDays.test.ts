import { describe, expect, it } from 'vitest';
import {
  currentDayId,
  daySegment,
  daySplitError,
  formulaStopAt,
  playsRound,
  roundSize,
  startedRoundSizes,
} from './competitionDays';

const d1 = { eventDayId: 'd1', date: '2027-01-02' };
const d2 = { eventDayId: 'd2', date: '2027-01-03' };
const d3 = { eventDayId: 'd3', date: '2027-01-04' };
const split = (eventDayId: string, fromRound: string) => ({
  eventDayId,
  fromRound,
  scratchAt: null,
});
const base = {
  firstDay: d1,
  days: [d1, d2, d3],
  previous: [],
  tableau: true,
  builtSize: null,
  startedSizes: [],
};

describe('épreuve sur plusieurs journées (ADR-0119)', () => {
  it('§1 : roundSize ne lit que T<puissance de 2>', () => {
    expect(roundSize('T16')).toBe(16);
    expect(roundSize('T3')).toBeNull();
    expect(roundSize('P1')).toBeNull();
  });

  it('§3 : chaque journée va de son from_round à celui de la suivante', () => {
    const splits = [split('d3', 'T4'), split('d2', 'T16')];
    const first = daySegment('d1', splits, 'd1')!;
    expect([first.pools, playsRound(first, 32), playsRound(first, 16)]).toEqual([
      true,
      true,
      false,
    ]);
    const second = daySegment('d1', splits, 'd2')!;
    expect([second.pools, playsRound(second, 16), playsRound(second, 8)]).toEqual([
      false,
      true,
      true,
    ]);
    expect(playsRound(second, 4)).toBe(false);
    expect(playsRound(daySegment('d1', splits, 'd3')!, 2)).toBe(true);
    expect(daySegment('d1', splits, 'd9')).toBeNull();
  });

  it('§5 : journée du jour, sinon la première', () => {
    expect(currentDayId('d1', [d1, d2], '2027-01-03')).toBe('d2');
    expect(currentDayId('d1', [d1, d2], '2027-02-01')).toBe('d1');
  });

  it('§7 : tour hors formule, dates non croissantes, tour commencé', () => {
    const next = [split('d2', 'T16')];
    expect(daySplitError({ ...base, next })).toBeNull();
    expect(daySplitError({ ...base, next, tableau: false })).toBe('round_unknown');
    expect(daySplitError({ ...base, next, builtSize: 8 })).toBe('round_unknown');
    expect(daySplitError({ ...base, next: [split('d3', 'T16'), split('d2', 'T8')] })).toBe('dates');
    expect(daySplitError({ ...base, next: [split('d1', 'T16')] })).toBe('dates');
    expect(daySplitError({ ...base, next, startedSizes: [16] })).toBe('round_started');
    expect(daySplitError({ ...base, next, startedSizes: [32] })).toBeNull();
    expect(daySplitError({ ...base, previous: next, next: [], startedSizes: [8] })).toBe(
      'round_started'
    );
  });

  it('§7 : tableau arrêté et tours commencés', () => {
    const next = [split('d2', 'T8')];
    expect(daySplitError({ ...base, next, stopAt: 8 })).toBe('round_unknown');
    expect(daySplitError({ ...base, next: [split('d2', 'T16')], stopAt: 8 })).toBeNull();
    expect(formulaStopAt([{ kind: 'pool' }, { kind: 'tableau', stopAt: 8 }])).toBe(8);
    expect(formulaStopAt([{ kind: 'tableau', stopAt: 8 }, { kind: 'tableau' }])).toBeNull();
    expect(
      startedRoundSizes([
        { round: 32, scoreA: 1, scoreB: 0 },
        { round: 16, status: 'in_progress' },
        { round: 8 },
        { round: 64, winner: 'a', isBye: true },
        { round: 3, winner: 'a' },
      ])
    ).toEqual([32, 16, 2]);
  });
});
