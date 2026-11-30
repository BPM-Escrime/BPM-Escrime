// @vitest-environment jsdom
/**
 * Tour Quest (docs/adr/0051) : le réglage questExcludedKeepsPoints de l'épreuve est passé au
 * calcul du classement (QuestPhaseView) ; absent : faux (épreuve d'avant la règle).
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { Weapon } from '../../../shared/types';

const { seen } = vi.hoisted(() => ({ seen: [] as Array<boolean | undefined> }));
vi.mock('../QuestPhaseView', () => ({
  default: (props: { excludedKeepsPoints?: boolean }) => {
    seen.push(props.excludedKeepsPoints);
    return <div data-testid="quest-view" />;
  },
}));

import QuestSection from './QuestSection';

const props = (excludedKeepsPoints?: boolean) => ({
  isActive: true,
  questConfig: {} as never,
  weapon: Weapon.LASER,
  poolMaxScore: 25,
  excludedKeepsPoints,
  getCheckedInFencers: () => [],
  overallRanking: [],
  setOverallRanking: vi.fn(),
  setRankingValidated: vi.fn(),
  setCurrentPhase: vi.fn(),
  handleQuestConfigUpdate: vi.fn(),
});

describe('QuestSection : règle VIII.7 transmise au Tour Quest (docs/adr/0051)', () => {
  it.each([true, false, undefined])('réglage %s transmis tel quel', async value => {
    seen.length = 0;
    const { findByTestId } = render(<QuestSection {...props(value)} />);
    await findByTestId('quest-view');
    await waitFor(() => expect(seen[seen.length - 1]).toBe(value));
  });
});
