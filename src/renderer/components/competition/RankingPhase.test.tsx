// @vitest-environment jsdom
/**
 * Tests : RankingPhase — origine du classement général (#2746) : formule par `formulaOf`
 * (enregistrée, sinon décodée des réglages, ADR-0036), tour courant ou tour consulté
 * Licensed under GPL-3.0
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { Category, Weapon, type Competition, type Pool } from '../../../shared/types';
import type { RankingOriginLine } from '../../../shared/domain/ranking/rankingOrigin';
import type { FormulaV2 } from '../../../shared/domain/formula/formulaV2';

const seen = vi.hoisted(() => [] as Array<{ origin?: readonly RankingOriginLine[] }>);
vi.mock('../PoolRankingView', () => ({
  default: (props: { origin?: readonly RankingOriginLine[] }) => {
    seen.push(props);
    return null;
  },
}));
vi.mock('../../../features/teamEntry/TeamRankingPanel', () => ({ default: () => null }));

import RankingPhase from './RankingPhase';

const pool = (over: Record<string, unknown> = {}) => ({
  kind: 'pool',
  id: `p-${Math.random()}`,
  sizeMin: 5,
  sizeMax: 7,
  maxScore: 5,
  timerSeconds: 180,
  qualification: { mode: 'percentage', percentage: 80 },
  seeding: 'previous_round',
  boutOrder: 'fie',
  ...over,
});
const stored = {
  version: 2,
  phases: [pool(), pool({ ranking: 'cumulative' })],
  general: {},
} as unknown as FormulaV2;

const competition = (settings: Record<string, unknown>) =>
  ({ weapon: Weapon.EPEE, category: Category.SENIOR, settings }) as unknown as Competition;

function originOf(
  formulaSource: Competition,
  currentPoolRound: number,
  viewed: number | null = null
) {
  seen.length = 0;
  const noop = () => undefined;
  render(
    <RankingPhase
      poolRoundSelector={null}
      viewedPoolRound={viewed}
      viewedRoundPools={viewed ? ([] as Pool[]) : null}
      currentPoolRound={currentPoolRound}
      formulaSource={formulaSource}
      computeRoundRanking={() => []}
      computeOverallRankingAllRounds={() => []}
      pools={[]}
      overallRanking={[]}
      weapon={Weapon.EPEE}
      competitionTitle="T"
      hasDirectElimination
      skipPoolPhase={false}
      poolWinnersOnly={false}
      postPoolSplitCriteria={undefined}
      splitOffCompetitionIds={undefined}
      onGoToTableau={noop}
      onGoToResults={noop}
      onPoolsChange={noop}
      onRankingChange={noop}
      onSplitOff={noop}
      nextRoundAction={undefined}
      isTeamEntry={false}
      launchedWave={0}
      teamFencers={[]}
      teamStats={new Map()}
      rankingFilters={[]}
    />
  );
  return seen[0]?.origin;
}

describe('RankingPhase – origine du classement général (#2746)', () => {
  it('tour courant (currentPoolRound) : clôture du tour sur le cumul, puis éliminés du tour 1', () => {
    expect(originOf(competition({ formula: stored }), 2)).toEqual([
      { kind: 'pools', round: 2, rounds: 2, cumulative: true, places: true, criteria: 'standard' },
      {
        kind: 'pools',
        round: 1,
        rounds: 2,
        cumulative: false,
        places: false,
        criteria: 'standard',
      },
    ]);
    expect(originOf(competition({ formula: stored }), 1)).toEqual([
      { kind: 'pools', round: 1, rounds: 2, cumulative: false, places: true, criteria: 'standard' },
    ]);
  });

  it('tour terminé consulté : sa clôture seule', () => {
    expect(originOf(competition({ formula: stored }), 2, 1)).toEqual([
      { kind: 'pools', round: 1, rounds: 2, cumulative: false, places: true, criteria: 'standard' },
    ]);
  });

  it('épreuve sans formule enregistrée : formule décodée des réglages (formulaOf)', () => {
    const origin = originOf(competition({}), 1);
    expect(origin?.[0]).toMatchObject({ kind: 'pools', round: 1, places: true });
  });
});
