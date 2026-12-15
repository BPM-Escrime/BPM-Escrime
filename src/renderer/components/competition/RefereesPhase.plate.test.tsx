// @vitest-environment jsdom
/**
 * Phase Arbitres et consolante (docs/adr/0078) : les matchs de la consolante comptent dans les
 * statistiques des arbitres, comme ceux du tableau et des tableaux de classement
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { Competition } from '../../../shared/types';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';

const seen: { statsTableauMatches?: TableauMatch[] } = {};
vi.mock('../RefereeManager', () => ({
  RefereeManagerComponent: (props: { statsTableauMatches: TableauMatch[] }) => {
    seen.statsTableauMatches = props.statsTableauMatches;
    return null;
  },
}));

import RefereesPhase from './RefereesPhase';

const match = (id: string) => ({ id }) as unknown as TableauMatch;
const base = {
  competition: { id: 'c1' } as Competition,
  referees: [],
  setReferees: vi.fn(),
  pools: [],
  poolHistory: [],
  assignableMatches: [],
  tableauMatches: [match('t-1')],
  setTableauMatches: vi.fn(),
  consolationBrackets: [],
  setConsolationBrackets: vi.fn(),
  applyPoolRefereeAssignments: vi.fn(),
};

describe('RefereesPhase : statistiques avec la consolante (docs/adr/0078)', () => {
  it('matchs de la consolante ajoutés aux matchs du tableau', () => {
    render(<RefereesPhase {...base} plateMatches={[match('plate-1-0'), match('plate-2-0')]} />);
    expect(seen.statsTableauMatches?.map(m => m.id)).toEqual(['t-1', 'plate-1-0', 'plate-2-0']);
  });

  it('sans consolante : tableau seul', () => {
    render(<RefereesPhase {...base} />);
    expect(seen.statsTableauMatches?.map(m => m.id)).toEqual(['t-1']);
  });
});
