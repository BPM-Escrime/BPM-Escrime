// @vitest-environment jsdom
/**
 * Onglet Arbitres : listes avec rôles transmises à assignMatches (docs/adr/0084 §5).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { Competition, Referee } from '../../../shared/types';
import RefereesPhase from './RefereesPhase';

type Extras = Map<string, Array<{ refereeId: string; role: string }>>;
let emit: (a: Map<string, Referee>, extras?: Extras) => Promise<void>;
vi.mock('../RefereeManager', () => ({
  RefereeManagerComponent: (p: { onAssignmentsChange: typeof emit }) => {
    emit = p.onAssignmentsChange;
    return null;
  },
}));

describe('RefereesPhase : assignMatches (docs/adr/0084 §5)', () => {
  it('liste complète quand des rôles sont posés, principal seul sinon, match vidé compris', async () => {
    const assign = vi.fn(async () => 'recorded' as const);
    render(
      <RefereesPhase
        competition={{ id: 'c1' } as Competition}
        referees={[]}
        setReferees={vi.fn()}
        pools={[]}
        poolHistory={[]}
        assignableMatches={[]}
        tableauMatches={[]}
        setTableauMatches={vi.fn()}
        consolationBrackets={[]}
        setConsolationBrackets={vi.fn()}
        applyPoolRefereeAssignments={vi.fn()}
        assign={assign}
      />
    );
    const list = [
      { refereeId: 'r1', role: 'P' },
      { refereeId: 'r2', role: 'A' },
    ];
    await emit(
      new Map([
        ['m1', { id: 'r1' } as Referee],
        ['m2', { id: 'r3' } as Referee],
      ]),
      new Map([
        ['m1', list],
        ['m3', []],
      ])
    );
    expect(assign).toHaveBeenCalledWith({
      matches: [
        { matchId: 'm1', referees: list },
        { matchId: 'm2', refereeId: 'r3' },
        { matchId: 'm3', referees: [] },
      ],
    });
  });
});
