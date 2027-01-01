// @vitest-environment jsdom
/**
 * Feuille du juge sur tablette (docs/adr/0127 § 10) : une vue à la fois pour qu'une phrase ou une
 * cellule tienne sans défilement, notes des critères au doigt aux bornes et au pas du profil.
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

let ballot: unknown = null;
vi.mock('../../hooks/useArtisticState', () => ({
  useArtisticBallot: () => ballot,
  useArtisticReports: () => ({ reports: [], votes: [] }),
}));

import { KATA_LASER_2026_2027 as KATA, rulesScaleOf } from '../../../shared/domain/artistic';
import JudgeSheet from './JudgeSheet';

const run = vi.fn(async (): Promise<unknown> => ({ ballotVersion: 1 }));
const laser = {
  programs: ['single'],
  artisticCriteria: ['story', 'space'],
  difficultyCoefficients: { simple: 0.8, complex: 0.9, advanced: 1 },
  phraseMax: 10,
  artisticCriterionMax: 10,
};
const stepped = {
  ...laser,
  criteria: [
    { id: 'story', max: 10, step: 1 },
    { id: 'space', max: 3, step: 0.5 },
  ],
};

const sheet = (profile: object = stepped, program = 'single') =>
  render(
    <JudgeSheet
      competitionId="c1"
      performance={
        { performanceId: 'p1', title: 'Duel', order: 1, ballots: [], score: null } as never
      }
      judgeId="J1"
      program={program as never}
      profile={profile as never}
      run={run as never}
      compact
    />
  );
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const tab = (name: RegExp) =>
  within(screen.getByRole('group', { name: 'artistic.views' })).getByRole('button', { name });
const sent = () => (run.mock.calls.slice(-1)[0] as unknown as [string, any])[1];
const criterion = (name: string) => within(screen.getByRole('group', { name }));

beforeEach(() => {
  run.mockClear();
  ballot = { ballotVersion: 0, phrases: [], criteria: {}, cells: [] };
});

describe('phrase', () => {
  it('une vue à la fois : phrase, critères, phrases notées', () => {
    sheet();
    expect(button('7')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('group', { name: 'artistic.criterion_story /10' })).toBeNull();
    fireEvent.click(tab(/artistic.criteria 0\/2/));
    expect(screen.getByRole('group', { name: 'artistic.criterion_story /10' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'artistic.mark' })).toBeNull();
    fireEvent.click(tab(/artistic.view_marked/));
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('critères au doigt : bornes et pas du profil, un second appui retire la note', async () => {
    sheet();
    fireEvent.click(tab(/artistic.criteria/));
    const names = (n: string) =>
      criterion(n)
        .getAllByRole('button')
        .map(b => b.textContent);
    expect(names('artistic.criterion_story /10')).toEqual(
      Array.from({ length: 11 }, (_, i) => String(i))
    );
    expect(names('artistic.criterion_space /3')).toEqual(['0', '0.5', '1', '1.5', '2', '2.5', '3']);
    // Pas du règlement : aucune saisie libre
    expect(screen.queryByRole('textbox', { name: /criterion_/ })).toBeNull();
    const eight = () =>
      criterion('artistic.criterion_story /10').getByRole('button', { name: '8' });
    fireEvent.click(eight());
    expect(sent().criteria).toEqual({ story: 8, space: null });
    await waitFor(() => expect(eight()).toBeEnabled());
    fireEvent.click(eight());
    expect(sent().criteria).toEqual({ story: null, space: null });
  });

  it('profil sans pas : boutons 0 à 10 et note libre gardée', () => {
    sheet(laser);
    fireEvent.click(tab(/artistic.criteria/));
    expect(criterion('artistic.criterion_story /10').getAllByRole('button')).toHaveLength(11);
    const other = screen.getByRole('textbox', { name: 'artistic.criterion_story /10' });
    fireEvent.change(other, { target: { value: '7,5' } });
    fireEvent.blur(other);
    expect(sent().criteria).toEqual({ story: 7.5, space: null });
  });

  it('pas 0,1 : notes arrondies, maximum gardé ; trop de notes : saisie libre seule', () => {
    sheet({
      ...laser,
      criteria: [
        { id: 'story', max: 0.3, step: 0.1 },
        { id: 'space', max: 10, step: 0.1 },
      ],
    });
    fireEvent.click(tab(/artistic.criteria/));
    expect(
      criterion('artistic.criterion_story /0.3')
        .getAllByRole('button')
        .map(b => b.textContent)
    ).toEqual(['0', '0.1', '0.2', '0.3']);
    expect(criterion('artistic.criterion_space /10').queryByRole('button')).toBeNull();
    const free = screen.getByRole('textbox', { name: 'artistic.criterion_space /10' });
    fireEvent.change(free, { target: { value: '7,3' } });
    fireEvent.blur(free);
    expect(sent().criteria).toEqual({ story: null, space: 7.3 });
  });

  it('modifier une phrase notée ramène à la vue de la phrase', () => {
    ballot = {
      ballotVersion: 1,
      phrases: [{ phraseId: 'p1', difficulty: 'simple', mark: 4 }],
      criteria: {},
    };
    sheet();
    fireEvent.click(tab(/artistic.view_marked/));
    fireEvent.click(button('artistic.edit_phrase'));
    expect(screen.getByText('artistic.sheet_editing:{"n":1}')).toBeVisible();
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('élément /20 (une phrase = un élément, ADR-0124)', () => {
  const profile = {
    scoreFormulaId: 'laser_elements_art20',
    programs: ['single'],
    artisticCriteria: ['composition'],
    artisticCriterionMax: 3,
    criterionStep: 0.5,
    technicalMax: 5,
  };
  const element = (elementId: string) => ({
    elementId,
    type: 'full_cell',
    cells: [4],
    baseValue: 2,
  });
  const element1 = () => screen.queryByRole('group', { name: /^e1 ·/ });
  const element2 = () => screen.queryByRole('group', { name: /^e2 ·/ });

  it('un élément à la fois, le suivant s’affiche seul ; critères au doigt à part', async () => {
    render(
      <JudgeSheet
        competitionId="c1"
        performance={
          {
            performanceId: 'p1',
            title: 'Solo',
            order: 1,
            elements: [element('e1'), element('e2')],
            ballots: [],
            score: null,
          } as never
        }
        judgeId="J1"
        program={'single' as never}
        profile={profile as never}
        run={run as never}
        compact
      />
    );
    expect(element1()).toBeInTheDocument();
    expect(element2()).toBeNull();
    fireEvent.click(button(/artistic.level_70/));
    await waitFor(() => expect(element2()).toBeInTheDocument());
    expect(element1()).toBeNull();
    fireEvent.click(button(/^e1 ✓/));
    expect(element1()).toBeInTheDocument();
    fireEvent.click(tab(/artistic.criteria/));
    expect(element1()).toBeNull();
    const group = criterion('artistic.criterion_composition /3');
    expect(group.getAllByRole('button')).toHaveLength(7);
    await waitFor(() => expect(group.getByRole('button', { name: '2.5' })).toBeEnabled());
    fireEvent.click(group.getByRole('button', { name: '2.5' }));
    expect(sent().criteria).toEqual({ composition: 2.5 });
  });
});

describe('cellule de Kata', () => {
  const profile = { ...rulesScaleOf(KATA), programs: ['run1', 'run2'] };
  const pass = (n: number) => screen.queryByRole('group', { name: new RegExp(`"n":${n}}`) });

  it('une passe à la fois ; les choix des autres passes restent', async () => {
    sheet(profile, 'run1');
    await screen.findByRole('button', { name: 'artistic.kata_validate_cell' });
    expect(pass(1)).toBeInTheDocument();
    expect(pass(2)).toBeNull();
    fireEvent.click(button('artistic.kata_missed'));
    fireEvent.click(button('artistic.kata_pass:{"n":2}'));
    expect(pass(1)).toBeNull();
    fireEvent.click(button('artistic.kata_clean'));
    expect(button(/kata_pass:\{"n":1\} ✗/)).toBeInTheDocument();
    fireEvent.click(button('artistic.kata_validate_cell'));
    expect(sent().cells[0].passes.slice(0, 2)).toEqual([{ missed: true }, {}]);
  });
});
