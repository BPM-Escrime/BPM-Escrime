import { describe, expect, it } from 'vitest';
import { buildReplayDay, replayFactsAt, replayReport, REPLAY_BASE } from './dayReplay';
import type { DayFacts } from './dayTimeline';

const MIN = 60_000;
const scratch = Date.UTC(2026, 2, 14, 8, 0);
const times = (from: number, n: number) =>
  Array.from({ length: n }, (_, i) => scratch + (from + (i + 1) * 6) * MIN);

const day: DayFacts = {
  stripCount: 2,
  stripRules: { 1: { competitions: ['uuid-a'], pools: true, tableau: true, tableauMax: null } },
  referees: { E: 2 },
  now: scratch + 600 * MIN,
  entries: [{ competitionId: 'uuid-a', lastName: 'DUPONT' } as never],
  refereePeople: [{ id: 'r1', weapons: ['E'], lastName: 'DURAND' } as never],
  competitions: [
    {
      id: 'uuid-a',
      weapon: 'E',
      fencers: 8,
      team: false,
      scratchAt: scratch,
      order: 0,
      pools: true,
      poolMaxScore: 5,
      tableau: false,
      tableauMaxScore: 15,
      poolFacts: [
        { number: 1, size: 4, entered: 6, total: 6, strip: 1 },
        { number: 2, size: 4, entered: 6, total: 6, strip: 2 },
      ],
      tableauFacts: [],
      lastActivityAt: scratch + 36 * MIN,
      finished: true,
    },
  ],
};
const blockTimes = new Map([
  ['uuid-a:pool:1', times(0, 6)],
  ['uuid-a:pool:2', times(0, 6)],
]);

describe('rejeu d’une journée (#2705)', () => {
  const replay = buildReplayDay(day, blockTimes);

  it('anonymise : ni identifiant, ni nom, ni date réelle', () => {
    const json = JSON.stringify(replay);
    expect(json).not.toMatch(/uuid|DUPONT|DURAND/);
    expect(replay.events[0].id).toBe('e1');
    expect(replay.stripRules![1].competitions).toEqual(['e1']);
    expect(replay.events[0].scratchAt).toBe(REPLAY_BASE + 8 * 60 * MIN);
  });

  it('écarte une épreuve sans fin de match', () => {
    expect(buildReplayDay(day, new Map()).events).toEqual([]);
  });

  it('donne les faits connus à l’instant demandé', () => {
    const half = replayFactsAt(replay, REPLAY_BASE + (8 * 60 + 18) * MIN);
    expect(half.competitions[0].poolFacts.map(p => p.entered)).toEqual([3, 3]);
    expect(replayFactsAt(replay, half.now, true).competitions[0].poolFacts).toEqual([]);
  });

  it('mesure l’écart au scratch et recalé, et la dérive', () => {
    const report = replayReport(replay);
    expect(report.events[0].actualEnd).toBe(REPLAY_BASE + (8 * 60 + 36) * MIN);
    expect(report.day.scratch).toBe(report.events[0].scratch);
    expect(report.events[0].scratch).toEqual(expect.any(Number));
    // 36 min de journée : aucun recalage 1 h avant la fin
    expect(report.day.horizons.map(h => h.error)).toEqual([null, null, null]);
    expect(report.drift.tableau).toBeNull();
    expect(report.drift.pool).toBeGreaterThan(0);
  });
});
