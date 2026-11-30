/**
 * Barrage ouvert devenu inutile (docs/adr/0049, amendée le 2026-11-30) : la coupe ou le tirage
 * écrit sans lui (PoolRoundClosed, PoolsGenerated, TableauGenerated, GroupSplitOff,
 * SplitRankingImported) le retire de la projection, sans nouvel événement ; un barrage clos
 * reste, marqué appliqué.
 */
import { describe, expect, it } from 'vitest';
import { projectCompetition } from './projectCompetition';

const generated = (barrageId: string, bar: number) => ({
  type: 'BarrageGenerated',
  payload: {
    barrageId,
    phase: 'poules',
    bar,
    places: 1,
    fencerIds: ['a', 'b'],
    matches: [{ matchId: `${barrageId}-m`, fencerAId: 'a', fencerBId: 'b' }],
    maxScore: 5,
  },
});

const APPLYING: Array<[string, Record<string, unknown>]> = [
  ['PoolRoundClosed', { round: 1, qualifierCount: 3, eliminatedIds: [] }],
  ['PoolsGenerated', { round: 1, pools: [] }],
  ['TableauGenerated', { size: 4, matches: [] }],
  ['GroupSplitOff', { group: 'A', targetCompetitionId: 'c2', fencerIds: [] }],
  ['SplitRankingImported', { sourceCompetitionId: 'c1', group: 'A', ranking: [] }],
];

describe('projection : barrage ouvert effacé par la coupe (ADR-0049, amendée le 2026-11-30)', () => {
  it.each(APPLYING)(
    '%s retire le barrage ouvert, garde le barrage clos (appliqué)',
    (type, payload) => {
      const facts = projectCompetition([
        generated('clos', 3),
        {
          type: 'ScoreRecorded',
          payload: { matchId: 'clos-m', barrageId: 'clos', scoreA: 5, scoreB: 2, winnerId: 'a' },
        },
        {
          type: 'BarrageCompleted',
          payload: { barrageId: 'clos', order: ['a', 'b'], drawn: false },
        },
        generated('ouvert', 5),
        { type, payload },
      ] as never);
      expect(facts.barrages.map(b => [b.barrageId, b.applied])).toEqual([['clos', true]]);
    }
  );

  it('sans coupe ni tirage : le barrage ouvert reste', () => {
    const facts = projectCompetition([generated('ouvert', 3)] as never);
    expect(facts.barrages.map(b => b.barrageId)).toEqual(['ouvert']);
  });
});
