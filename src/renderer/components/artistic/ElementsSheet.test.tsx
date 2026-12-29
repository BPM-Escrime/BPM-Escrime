// @vitest-environment jsdom
/** Feuille /20 et déclaration des éléments (docs/adr/0124). */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
const ballot = { ballotVersion: 0, phrases: [], criteria: {} };
vi.mock('../../hooks/useArtisticState', () => ({ useArtisticBallot: () => ballot }));

import JudgeSheet from './JudgeSheet';
import ElementDeclaration from './ElementDeclaration';

const run = vi.fn(async () => ({ ballotVersion: 1 }));
const profile = {
  scoreFormulaId: 'laser_elements_art20',
  artisticCriteria: ['composition'],
  artisticCriterionMax: 3,
  criterionStep: 0.5,
  technicalMax: 5,
} as never;
const performance = (elements: object[], ballots: object[] = [], format: string | null = null) =>
  ({
    performanceId: 'p1',
    title: 'Solo',
    order: 1,
    elements,
    format,
    status: 'planned',
    ballots,
    score: null,
  }) as never;
const element = { elementId: 'e1', type: 'full_cell', cells: [4], baseValue: 2 };
const sent = () => (run.mock.calls[0] as unknown as [string, any])[1];

beforeEach(() => run.mockClear());

describe('feuille /20', () => {
  const sheet = (elements: object[]) =>
    render(
      <JudgeSheet
        competitionId="c1"
        performance={performance(elements)}
        judgeId="J1"
        program="single"
        profile={profile}
        run={run as never}
      />
    );

  it('un niveau envoie le bulletin ; critère non noté reste nul', async () => {
    sheet([element]);
    fireEvent.click(screen.getByRole('button', { name: /artistic.level_70/ }));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(sent().phrases).toEqual([{ phraseId: 'e1', difficulty: 'simple', mark: 70 }]);
    expect(sent().criteria).toEqual({ composition: null });
  });

  it('niveau inchangé : pas de renvoi ; envoi en cours : le suivant est bloqué', async () => {
    let release: (v: { ballotVersion: number }) => void = () => {};
    run.mockImplementationOnce(() => new Promise(r => (release = r)));
    sheet([element]);
    fireEvent.click(screen.getByRole('button', { name: /artistic.level_70/ }));
    fireEvent.click(screen.getByRole('button', { name: /artistic.level_90/ }));
    expect(run).toHaveBeenCalledTimes(1);
    release({ ballotVersion: 1 });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /artistic.level_70/ })).toBeEnabled()
    );
    fireEvent.click(screen.getByRole('button', { name: /artistic.level_70/ }));
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('sans déclaration : rien à noter', () => {
    sheet([]);
    expect(screen.getByText('artistic.elements_none')).toBeInTheDocument();
  });
});

describe('déclaration des éléments', () => {
  const setup = (ballots: object[] = []) =>
    render(
      <ElementDeclaration
        competitionId="c1"
        performance={performance([element], ballots)}
        technicalMax={5}
        run={run as never}
      />
    );

  it('affiche les repères du format choisi', () => {
    render(
      <ElementDeclaration
        competitionId="c1"
        performance={performance([element], [], 'duo')}
        technicalMax={5}
        run={run as never}
      />
    );
    expect(screen.getByText('artistic.element_guide')).toBeInTheDocument();
  });

  it('enregistre la déclaration', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'artistic.declare_elements' }));
    expect(sent().elements).toEqual([{ type: 'full_cell', cells: [4], baseValue: 2 }]);
  });

  it('figée dès qu’un bulletin existe', () => {
    setup([{ program: 'single', judgeId: 'J1' }]);
    expect(screen.queryByRole('button', { name: 'artistic.declare_elements' })).toBeNull();
    expect(screen.getByText('artistic.elements_locked')).toBeInTheDocument();
  });
});
