import { readdirSync, readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { formatReplayReport, replayReport, type ReplayDay } from './dayReplay';

const dir = path.join(__dirname, '__fixtures__', 'journees');
const files = readdirSync(dir).filter(f => f.endsWith('.json'));

describe('journées rejouées (#2705)', () => {
  it.each(files)('%s : le planificateur donne une fin à chaque épreuve', file => {
    const day = JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as ReplayDay;
    const report = replayReport(day);
    if (process.env.npm_lifecycle_event === 'replay:days')
      process.stdout.write(`\n${formatReplayReport(file, report)}\n`);
    expect(report.events).toHaveLength(day.events.length);
    for (const e of report.events) expect(e.scratch).not.toBeNull();
  });
});
