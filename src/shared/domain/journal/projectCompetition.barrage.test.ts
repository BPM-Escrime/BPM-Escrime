/**
 * Barrage ouvert devenu inutile (docs/adr/0049, amendée le 2026-11-30) : la coupe ou le tirage
 * écrit après un retrait qui le rend inutile (PoolRoundClosed, PoolsGenerated, TableauGenerated,
 * GroupSplitOff, SplitRankingImported) le retire de la projection, sans nouvel événement ; un
 * barrage encore exigé reste ; un barrage clos reste, marqué appliqué.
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
    fencerIds: [`${barrageId}-a`, `${barrageId}-b`],
    matches: [
      { matchId: `${barrageId}-m`, fencerAId: `${barrageId}-a`, fencerBId: `${barrageId}-b` },
    ],
    maxScore: 5,
  },
});

const withdrawn = (fencerId: string) => ({
  type: 'FencerWithdrawn',
  payload: { fencerId, reason: 'abandon', matchId: null, forfeitedMatchIds: [] },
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
    '%s retire le barrage ouvert devenu inutile (retrait), garde le barrage clos (appliqué)',
    (type, payload) => {
      const facts = projectCompetition([
        generated('clos', 3),
        {
          type: 'ScoreRecorded',
          payload: {
            matchId: 'clos-m',
            barrageId: 'clos',
            scoreA: 5,
            scoreB: 2,
            winnerId: 'clos-a',
          },
        },
        {
          type: 'BarrageCompleted',
          payload: { barrageId: 'clos', order: ['clos-a', 'clos-b'], drawn: false },
        },
        generated('ouvert', 5),
        withdrawn('ouvert-b'),
        { type, payload },
      ] as never);
      expect(facts.barrages.map(b => [b.barrageId, b.applied])).toEqual([['clos', true]]);
    }
  );

  it.each(APPLYING)('%s garde un barrage ouvert encore exigé (aucun retrait)', (type, payload) => {
    const facts = projectCompetition([generated('ouvert', 3), { type, payload }] as never);
    expect(facts.barrages.map(b => [b.barrageId, b.applied])).toEqual([['ouvert', false]]);
  });

  it('sans coupe ni tirage : le barrage ouvert reste, même après un retrait', () => {
    const facts = projectCompetition([generated('ouvert', 3), withdrawn('ouvert-b')] as never);
    expect(facts.barrages.map(b => b.barrageId)).toEqual(['ouvert']);
  });
});
