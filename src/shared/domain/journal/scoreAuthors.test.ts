import { describe, it, expect } from 'vitest';
import { lastScoreAuthors } from './scoreAuthors';

const ev = (type: string, matchId: string, author: string | null = null) => ({
  type,
  payload: { matchId },
  source: 'station' as const,
  author,
});

describe('lastScoreAuthors (#2477)', () => {
  it('garde la dernière saisie et oublie un score effacé', () => {
    expect(
      lastScoreAuthors([
        ev('ScoreRecorded', 'm1', 'a'),
        ev('ScoreRecorded', 'm2', 'a'),
        ev('ScoreRecorded', 'm1', 'b'),
        ev('ScoreCleared', 'm2'),
      ])
    ).toEqual({ m1: { source: 'station', author: 'b' } });
  });
});
