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

  it('oublie le tableau effacé ou regénéré et la poule retirée, garde le reste', () => {
    const pool = (matchId: string, poolId: string) => ({
      type: 'ScoreRecorded',
      payload: { matchId, poolId },
      source: 'screen' as const,
      author: null,
    });
    const other = (type: string, payload: object = {}) => ({
      type,
      payload,
      source: 'screen' as const,
      author: null,
    });
    const base = [pool('a', 'p1'), pool('b', 'p2'), ev('ScoreRecorded', '8-0')];
    const keys = (e: ReturnType<typeof other>) =>
      Object.keys(lastScoreAuthors([...base, e])).sort();
    for (const type of ['TableauCleared', 'TableauStageClosed', 'TableauGenerated']) {
      expect(keys(other(type))).toEqual(['a', 'b']);
    }
    expect(keys(other('PoolsGenerated', { pools: [{ poolId: 'p1' }] }))).toEqual(['8-0', 'b']);
  });
});
