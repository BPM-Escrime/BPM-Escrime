import { describe, expect, it } from 'vitest';
import type { AnnouncedSchedule } from '../../types/eventDay';
import { mergedSchedule } from './announcedSchedule';

const block = (kind: 'pool' | 'tableau', index: number, start: string) => ({
  id: `c:${kind}:${index}`,
  kind,
  index,
  strips: [1],
  start,
  end: `${start}+`,
});
const day = (version: number, blocks: ReturnType<typeof block>[]): AnnouncedSchedule => ({
  competitionId: 'c',
  version,
  publishedAt: `p${version}`,
  blocks,
  event: {
    start: blocks[0].start,
    poolsEnd: null,
    tableauStart: null,
    finalAt: null,
    end: blocks[blocks.length - 1].end,
  },
});

describe('horaire annoncé d’une épreuve répartie (ADR-0119 §9)', () => {
  it('chaque jalon vient de la journée qui le joue ; version de la journée du jour', () => {
    const merged = mergedSchedule([
      {
        // Version antérieure à la répartition : ses tours du dimanche sont écartés
        schedule: day(1, [
          block('pool', 1, 'S09'),
          block('tableau', 32, 'S14'),
          block('tableau', 2, 'S18'),
        ]),
        plays: (kind, index) => kind === 'pool' || index > 16,
        current: false,
      },
      {
        schedule: day(2, [block('tableau', 16, 'D09'), block('tableau', 2, 'D12')]),
        plays: (kind, index) => kind === 'tableau' && index <= 16,
        current: true,
      },
    ])!;
    expect(merged.event).toEqual({
      start: 'S09',
      poolsEnd: 'S09+',
      tableauStart: 'S14',
      finalAt: 'D12',
      end: 'D12+',
    });
    expect([merged.version, merged.publishedAt]).toEqual([2, 'p2']);
    expect(merged.blocks.map(b => b.start)).toEqual(['D09', 'D12', 'S09', 'S14']);
  });
});
