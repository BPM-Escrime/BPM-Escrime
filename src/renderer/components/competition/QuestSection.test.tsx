// @vitest-environment jsdom
/**
 * Tour Quest (docs/adr/0052) : le réglage questExcludedKeepsPoints des réglages de l'épreuve est
 * passé au Tour Quest (QuestPhaseView) ; absent : faux (épreuve d'avant la règle).
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { Weapon } from '../../../shared/types';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const { seen, tracked } = vi.hoisted(() => ({
  seen: [] as Array<boolean | undefined>,
  tracked: [] as unknown[],
}));
vi.mock('../QuestPhaseView', () => ({
  default: (props: { excludedKeepsPoints?: boolean; printTracking?: unknown }) => {
    seen.push(props.excludedKeepsPoints);
    tracked.push(props.printTracking);
    return <div data-testid="quest-view" />;
  },
}));

import QuestSection from './QuestSection';

const props = (keep?: boolean) => ({
  isActive: true,
  questConfig: {} as never,
  weapon: Weapon.LASER,
  poolMaxScore: 25,
  competitionSettings: keep === undefined ? undefined : { questExcludedKeepsPoints: keep },
  getCheckedInFencers: () => [],
  overallRanking: [],
  setOverallRanking: vi.fn(),
  setRankingValidated: vi.fn(),
  setCurrentPhase: vi.fn(),
  handleQuestConfigUpdate: vi.fn(),
});

describe('QuestSection : règle VIII.7 transmise au Tour Quest (docs/adr/0052)', () => {
  it.each([
    [true, true],
    [false, false],
    [undefined, false],
  ])('réglage de l’épreuve %s → règle %s', async (value, expected) => {
    seen.length = 0;
    const { findByTestId } = render(<QuestSection {...props(value)} />);
    await findByTestId('quest-view');
    await waitFor(() => expect(seen[seen.length - 1]).toBe(expected));
  });

  it('CompetitionView transmet les réglages de l’épreuve à la section (ADR-0052)', () => {
    const view = readFileSync(join(__dirname, '..', 'CompetitionView.tsx'), 'utf8');
    const block = view.slice(
      view.indexOf('<QuestSection'),
      view.indexOf('/>', view.indexOf('<QuestSection'))
    );
    expect(block).toContain('competitionSettings={competition.settings}');
  });
});

describe('QuestSection : suivi des impressions transmis au Tour Quest (docs/adr/0064)', () => {
  it('printTracking passé tel quel', async () => {
    const tracking = { index: new Map(), record: vi.fn() };
    tracked.length = 0;
    const { findByTestId } = render(
      <QuestSection {...props()} printTracking={tracking as never} />
    );
    await findByTestId('quest-view');
    await waitFor(() => expect(tracked[tracked.length - 1]).toBe(tracking));
  });
});
