import { readdirSync, readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { improvePlan } from '../planning/localSearch';
import { formatReplayReport, replayFactsAt, replayReport, type ReplayDay } from './dayReplay';
import { plannerInputOf } from './dayTimeline';

const dir = path.join(__dirname, '__fixtures__', 'journees');
const files = readdirSync(dir).filter(f => f.endsWith('.json'));

describe('journées rejouées (#2705)', () => {
  it.each(files)('%s : le planificateur donne une fin à chaque épreuve', file => {
    const day = JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as ReplayDay;
    const report = replayReport(day);
    if (process.env.npm_lifecycle_event === 'replay:days') {
      // Recherche locale (#2704) contre plan par liste, au scratch
      const start = Math.min(...day.events.map(e => e.scratchAt));
      const input = plannerInputOf(replayFactsAt(day, start, true));
      const t0 = performance.now();
      const found = improvePlan(input, { seed: 1 });
      const minutes = (i: number) => Math.round((found.initial[i] - found.cost[i]) / 60_000);
      process.stdout.write(
        `\n${formatReplayReport(file, report)}\n` +
          `recherche locale : fin de journée gagnée ${minutes(5)} min, somme des fins gagnée ` +
          `${minutes(6)} min, ${found.tried} essais en ${Math.round(performance.now() - t0)} ms\n`
      );
    }
    expect(report.events).toHaveLength(day.events.length);
    for (const e of report.events) expect(e.scratch).not.toBeNull();
  });
});
