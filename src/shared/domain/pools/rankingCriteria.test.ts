/**
 * Tests des critères de classement affichés (#2363) : la liste ↔ le tri réel.
 * Licensed under GPL-3.0
 */
import { describe, expect, it } from 'vitest';
import type { Fencer, Pool, PoolRanking } from '../../types';
import { calculateOverallRanking, calculateOverallRankingQuest } from './poolRanking';
import { compareQuestRanking } from './questPoints';
import {
  compareByCriteria,
  QUEST_OVERALL_CRITERIA,
  rankingCriteriaFor,
  STANDARD_OVERALL_CRITERIA,
} from './rankingCriteria';

function row(id: string, fields: Partial<PoolRanking> = {}): PoolRanking {
  return {
    fencer: { id, name: id, firstName: id } as unknown as Fencer,
    rank: 0,
    victories: 0,
    defeats: 0,
    matchesPlayed: 5,
    touchesScored: 0,
    touchesReceived: 0,
    index: 0,
    ratio: 0,
    questPoints: 0,
    ...fields,
  };
}

/** Pool minimal portant un classement déjà calculé (pool.ranking est lu tel quel). */
function poolWith(ranking: PoolRanking[]): Pool {
  return { id: 'p', fencers: [], matches: [], ranking } as unknown as Pool;
}

function orderOf(rows: PoolRanking[], quest: boolean): string[] {
  const pools = [poolWith(rows)];
  const sorted = quest ? calculateOverallRankingQuest(pools) : calculateOverallRanking(pools);
  return sorted.map(r => r.fencer.id);
}

describe('rankingCriteriaFor', () => {
  it('épée / fleuret / sabre : V/M, indice, touches données', () => {
    expect(rankingCriteriaFor(false)).toEqual(['victory_ratio', 'index', 'touches_scored']);
  });

  it('sabre laser : V/M, points Quest/match, indice, victoires par cotation', () => {
    expect(rankingCriteriaFor(true)).toEqual([
      'victory_ratio',
      'quest_per_match',
      'index',
      'quest_victories',
    ]);
  });
});

describe('critères standard : chaque critère de la liste départage réellement', () => {
  it('V/M prime sur tout le reste', () => {
    const order = orderOf(
      [
        row('low', { ratio: 0.4, index: 20, touchesScored: 50 }),
        row('high', { ratio: 0.8, index: -5, touchesScored: 1 }),
      ],
      false
    );
    expect(order).toEqual(['high', 'low']);
  });

  it('à V/M égal, l’indice départage', () => {
    const order = orderOf(
      [
        row('touches', { ratio: 0.6, index: 1, touchesScored: 40 }),
        row('index', { ratio: 0.6, index: 4, touchesScored: 10 }),
      ],
      false
    );
    expect(order).toEqual(['index', 'touches']);
  });

  it('à V/M et indice égaux, les touches données départagent', () => {
    const order = orderOf(
      [
        row('few', { ratio: 0.6, index: 2, touchesScored: 10 }),
        row('many', { ratio: 0.6, index: 2, touchesScored: 18 }),
      ],
      false
    );
    expect(order).toEqual(['many', 'few']);
  });

  it('tous critères égaux : ex aequo (même rang)', () => {
    const ranked = calculateOverallRanking([
      poolWith([
        row('a', { ratio: 0.6, index: 2, touchesScored: 10 }),
        row('b', { ratio: 0.6, index: 2, touchesScored: 10 }),
      ]),
    ]);
    expect(ranked.map(r => r.rank)).toEqual([1, 1]);
  });
});

describe('critères Sabre Laser : même ordre que le tri appliqué', () => {
  it('chaque critère a un cas qui ne se départage que par lui', () => {
    const cases: Array<{ id: string; a: PoolRanking; b: PoolRanking }> = [
      {
        id: 'victory_ratio',
        a: row('a', { ratio: 0.8, questPoints: 0 }),
        b: row('b', { ratio: 0.4, questPoints: 99 }),
      },
      {
        id: 'quest_per_match',
        a: row('a', { ratio: 0.6, questPoints: 20, index: -9 }),
        b: row('b', { ratio: 0.6, questPoints: 10, index: 9 }),
      },
      {
        id: 'index',
        a: row('a', { ratio: 0.6, questPoints: 10, index: 5 }),
        b: row('b', { ratio: 0.6, questPoints: 10, index: 1 }),
      },
      {
        id: 'quest_victories',
        a: row('a', { ratio: 0.6, questPoints: 10, index: 1, questVictories4: 2 }),
        b: row('b', {
          ratio: 0.6,
          questPoints: 10,
          index: 1,
          questVictories4: 1,
          questVictories3: 9,
        }),
      },
    ];
    const ids = QUEST_OVERALL_CRITERIA.map(c => c.id);
    expect(cases.map(c => c.id)).toEqual(ids);
    for (const c of cases) {
      expect(compareByCriteria(QUEST_OVERALL_CRITERIA)(c.a, c.b)).toBeLessThan(0);
      expect([c.b, c.a].sort(compareByCriteria(QUEST_OVERALL_CRITERIA))[0]).toBe(c.a);
    }
  });

  it('la liste reproduit compareQuestRanking sur des paires variées', () => {
    const values = [0, 0.5, 1];
    const rows: PoolRanking[] = [];
    for (const ratio of values) {
      for (const questPoints of [0, 10]) {
        for (const index of [-2, 3]) {
          for (const v4 of [0, 1]) {
            rows.push(
              row(`r${rows.length}`, {
                ratio,
                questPoints,
                index,
                questVictories4: v4,
                matchesPlayed: 5,
              })
            );
          }
        }
      }
    }
    const mine = compareByCriteria(QUEST_OVERALL_CRITERIA);
    for (const a of rows) {
      for (const b of rows) {
        expect(Math.sign(mine(a, b))).toBe(Math.sign(compareQuestRanking(a, b)));
      }
    }
  });

  it('la liste standard n’inclut pas les points Quest', () => {
    expect(STANDARD_OVERALL_CRITERIA.map(c => c.id)).not.toContain('quest_per_match');
  });
});
