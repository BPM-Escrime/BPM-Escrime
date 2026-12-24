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
  });

  const e = (type: string, payload: object) => ({
    type,
    payload,
    source: 'screen' as const,
    author: null,
  });
  const keys = (events: ReturnType<typeof e>[]) => Object.keys(lastScoreAuthors(events)).sort();

  it('tirage refait : oublie les poules du tour et les tableaux, garde les tours précédents', () => {
    expect(
      keys([
        e('PoolsGenerated', { round: 1, pools: [{ poolId: 'p1' }] }),
        e('ScoreRecorded', { matchId: 'a', poolId: 'p1' }),
        e('PoolsGenerated', { round: 2, pools: [{ poolId: 'p2' }] }),
        e('ScoreRecorded', { matchId: 'b', poolId: 'p2' }),
        e('ScoreRecorded', { matchId: '8-0' }),
        e('PoolsGenerated', { round: 2, pools: [{ poolId: 'p3' }] }),
      ])
    ).toEqual(['a']);
  });

  it('tableau d’un groupe : ses seuls matchs', () => {
    const base = [
      e('TableauGenerated', { group: 'F' }),
      e('TableauGenerated', { group: 'M' }),
      e('ScoreRecorded', { matchId: 'F:8-0' }),
      e('ScoreRecorded', { matchId: 'M:8-0' }),
    ];
    expect(keys([...base, e('TableauCleared', { group: 'F' })])).toEqual(['M:8-0']);
  });

  it('correction qui retire le tableau', () => {
    expect(
      keys([
        e('ScoreRecorded', { matchId: '8-0' }),
        e('ScoreRecorded', { matchId: 'a', poolId: 'p1', correction: { rebuildTableau: true } }),
      ])
    ).toEqual(['a']);
  });

  it('réintégration : oublie la saisie au statut spécial et les matchs de tableau rouverts', () => {
    expect(
      keys([
        e('ScoreRecorded', { matchId: 'a', poolId: 'p1', specialStatus: 'abandon', fencerId: 'x' }),
        e('ScoreRecorded', { matchId: 'b', poolId: 'p1' }),
        e('ScoreRecorded', { matchId: '8-0' }),
        e('FencerReinstated', { fencerId: 'x', restoredMatchIds: ['a', 'b', '8-0'] }),
      ])
    ).toEqual(['b']);
  });
});
