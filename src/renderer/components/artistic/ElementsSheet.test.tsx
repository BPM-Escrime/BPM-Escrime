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
    canDeclareElements: ballots.length === 0,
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

  it('élément suivant signalé, note retirable ; scores lus du moteur', async () => {
    const second = { ...element, elementId: 'e2' };
    const score = {
      judges: [{ judgeId: 'J1', status: 'complete', n1: 4.25, n2: 13.5, total: 17.75 }],
    };
    render(
      <JudgeSheet
        competitionId="c1"
        performance={{ ...(performance([element, second]) as object), score } as never}
        judgeId="J1"
        program="single"
        profile={profile}
        run={run as never}
      />
    );
    const current = () => document.querySelector('[aria-current="true"] legend')?.textContent;
    expect(current()).toContain('e1');
    expect(screen.getByText(/4\.25/)).toHaveTextContent(/13\.50.*17\.75/);
    fireEvent.click(screen.getAllByRole('button', { name: /artistic.level_70/ })[0]);
    await waitFor(() => expect(current()).toContain('e2'));
    fireEvent.click(screen.getByRole('button', { name: 'artistic.clear_phrase' }));
    await waitFor(() => expect(current()).toContain('e1'));
    expect((run.mock.calls[1] as unknown as [string, any])[1].phrases[0].mark).toBeNull();
  });

  it('clôture du bulletin complet, après confirmation', async () => {
    const score = { judges: [{ judgeId: 'J1', status: 'complete', n1: 2, n2: 3, total: 5 }] };
    render(
      <JudgeSheet
        competitionId="c1"
        performance={{ ...(performance([element]) as object), score } as never}
        judgeId="J1"
        program="single"
        profile={profile}
        run={run as never}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'artistic.close_ballot' }));
    fireEvent.click(screen.getByRole('button', { name: 'artistic.confirm' }));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect((run.mock.calls[0] as unknown as [string])[0]).toBe('closeArtisticBallot');
  });

  it('élément manquant : zéro annoté après confirmation, puis retirable', async () => {
    sheet([element]);
    fireEvent.click(screen.getByRole('button', { name: 'artistic.missing_phrase' }));
    expect(run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'artistic.confirm' }));
    await waitFor(() => expect(screen.getByText('(artistic.missing_tag)')).toBeInTheDocument());
    expect(sent().phrases[0]).toMatchObject({ mark: 0, missing: true });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'artistic.clear_phrase' })).toBeEnabled()
    );
    fireEvent.click(screen.getByRole('button', { name: 'artistic.clear_phrase' }));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(2));
    expect((run.mock.calls[1] as unknown as [string, any])[1].phrases[0]).toEqual({
      phraseId: 'e1',
      difficulty: 'simple',
      mark: null,
    });
  });

  it('modifier un élément ne touche pas aux autres', async () => {
    sheet([element, { ...element, elementId: 'e2' }]);
    const click = async (name: RegExp, i: number) => {
      const button = () => screen.getAllByRole('button', { name })[i];
      await waitFor(() => expect(button()).toBeEnabled());
      fireEvent.click(button());
    };
    await click(/artistic.level_70/, 0);
    await click(/artistic.level_90/, 1);
    await click(/artistic.level_40/, 0);
    await waitFor(() => expect(run).toHaveBeenCalledTimes(3));
    const last = (run.mock.calls[2] as unknown as [string, any])[1];
    expect(last.phrases.map((p: { mark: number }) => p.mark)).toEqual([40, 90]);
  });

  it('refus du moteur : le niveau affiché revient en arrière', async () => {
    run.mockResolvedValueOnce(null as never);
    sheet([element]);
    const level = () => screen.getByRole('button', { name: /artistic.level_70/ });
    fireEvent.click(level());
    await waitFor(() => expect(level()).toBeEnabled());
    await waitFor(() => expect(level()).toHaveAttribute('aria-pressed', 'false'));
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
