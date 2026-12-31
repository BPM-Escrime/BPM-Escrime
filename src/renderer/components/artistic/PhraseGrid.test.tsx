// @vitest-environment jsdom
/**
 * Phrase notée par critère (docs/adr/0125 § 6, 0088) : trois choix par phrase, envoi au dernier,
 * modification au bouton, refus du moteur.
 */
import '@testing-library/jest-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k),
  }),
}));

let ballot: unknown = { ballotVersion: 0, phrases: [], criteria: {} };
vi.mock('../../hooks/useArtisticState', () => ({ useArtisticBallot: () => ballot }));

import {
  CHOREO_LASER_2026_2027_R2 as CHOREO,
  personalRulesCopy,
  rulesScaleOf,
} from '../../../shared/domain/artistic';
import JudgeSheet from './JudgeSheet';

const run = vi.fn(async (): Promise<unknown> => ({ ballotVersion: 1 }));
const setup = (scale = rulesScaleOf(CHOREO)) =>
  render(
    <JudgeSheet
      competitionId="c1"
      performance={
        { performanceId: 'p1', title: 'Duel', order: 1, ballots: [], score: null } as never
      }
      judgeId="J1"
      program="single"
      profile={{ ...scale, programs: ['single'] } as never}
      run={run as never}
    />
  );
const pick = (criterion: string, level: string) =>
  fireEvent.click(
    within(screen.getByRole('group', { name: `artistic.criterion_${criterion}` })).getByRole(
      'button',
      { name: level }
    )
  );
const sent = () => (run.mock.calls.slice(-1)[0] as unknown as [string, any])[1];

beforeEach(() => {
  run.mockReset();
  run.mockResolvedValue({ ballotVersion: 1 });
  ballot = { ballotVersion: 0, phrases: [], criteria: {} };
});

describe('phrase à trois notes', () => {
  it('rien n’est envoyé avant le dernier critère ; la phrase suivante arrive vide', async () => {
    setup();
    pick('actions', 'artistic.level_90 (3)');
    pick('gesture', 'artistic.level_40 (2)');
    expect(run).not.toHaveBeenCalled();
    pick('moves', 'artistic.level_70 (2)');
    expect(sent().phrases).toEqual([
      {
        phraseId: 'p1',
        difficulty: 'simple',
        mark: 7,
        marks: { actions: 3, gesture: 2, moves: 2 },
      },
    ]);
    await waitFor(() =>
      expect(screen.getByText('artistic.sheet_next:{"n":2}')).toBeInTheDocument()
    );
    expect(document.querySelectorAll('.artistic-mark[aria-pressed="true"]')).toHaveLength(0);
    expect(screen.getByText(/3 \+ 2 \+ 2/)).toBeInTheDocument();
  });

  it('phrase modifiée : notes reprises, envoi au bouton seulement', () => {
    ballot = {
      ballotVersion: 1,
      criteria: {},
      phrases: [
        {
          phraseId: 'p1',
          difficulty: 'advanced',
          mark: 7,
          marks: { actions: 2, moves: 2, gesture: 3 },
        },
      ],
    };
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'artistic.edit_phrase' }));
    expect(document.querySelectorAll('.artistic-mark[aria-pressed="true"]')).toHaveLength(3);
    pick('actions', 'artistic.level_90 (3)');
    expect(run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'artistic.mark_validate' }));
    expect(sent().phrases[0]).toMatchObject({
      difficulty: 'advanced',
      mark: 8,
      marks: { actions: 3, moves: 2, gesture: 3 },
    });
  });

  it('phrase modifiée : la difficulté reste locale, part au bouton avec les critères', () => {
    ballot = {
      ballotVersion: 1,
      criteria: {},
      phrases: [
        {
          phraseId: 'p1',
          difficulty: 'simple',
          mark: 7,
          marks: { actions: 2, moves: 2, gesture: 3 },
        },
      ],
    };
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'artistic.edit_phrase' }));
    pick('actions', 'artistic.level_90 (3)');
    const advanced = screen.getByRole('button', { name: /difficulty_advanced/ });
    fireEvent.click(advanced);
    expect(run).not.toHaveBeenCalled();
    expect(advanced).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'artistic.mark_validate' }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(sent().phrases[0]).toMatchObject({
      difficulty: 'advanced',
      mark: 8,
      marks: { actions: 3, moves: 2, gesture: 3 },
    });
  });

  it('phrase manquante modifiée : la difficulté part au bouton, elle reste manquante', () => {
    ballot = {
      ballotVersion: 1,
      criteria: {},
      phrases: [{ phraseId: 'p1', difficulty: 'simple', mark: 0, missing: true }],
    };
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'artistic.edit_phrase' }));
    fireEvent.click(screen.getByRole('button', { name: /difficulty_advanced/ }));
    expect(run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'artistic.mark_validate' }));
    expect(sent().phrases[0]).toMatchObject({ difficulty: 'advanced', mark: 0, missing: true });
  });

  it('envoi refusé : la phrase reste à noter, ses choix à l’écran', async () => {
    run.mockResolvedValue(null);
    setup();
    pick('actions', 'artistic.level_90 (3)');
    pick('gesture', 'artistic.level_40 (2)');
    pick('moves', 'artistic.level_70 (2)');
    await waitFor(() => expect(run).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByText('artistic.sheet_next:{"n":1}')).toBeInTheDocument()
    );
    expect(document.querySelectorAll('.artistic-mark[aria-pressed="true"]')).toHaveLength(3);
  });

  it('règlement personnalisé : ses propres libellés', () => {
    setup(rulesScaleOf(personalRulesCopy(CHOREO, 'club'), 1));
    const group = screen.getByRole('group', { name: 'Actions' });
    expect(within(group).getByRole('button', { name: 'Faible (1)' })).toBeInTheDocument();
  });
});
