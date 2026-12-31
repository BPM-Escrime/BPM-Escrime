// @vitest-environment jsdom
/**
 * Feuille de juge d'un Kata (docs/adr/0125 § 6, 0088) : une cellule à la fois, envoi à la
 * validation, choix non validés gardés, connexions déclarées seulement.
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
vi.mock('../../hooks/useArtisticState', () => ({ useArtisticBallot: () => ballot }));

import {
  KATA_LASER_2026_2027 as PLAIN,
  KATA_LASER_2026_2027_R2 as KATA,
  personalRulesCopy,
  rulesScaleOf,
  type CellMark,
  type RulesProfile,
} from '../../../shared/domain/artistic';
import JudgeSheet from './JudgeSheet';

const run = vi.fn(async (): Promise<unknown> => ({ ballotVersion: 1 }));
const FORMS = ['F2', 'F1', 'F3', 'F4', 'F5', 'F6'];
const declared = { cells: FORMS.map((form, i) => ({ form, connected: i === 0 })) };
const name = (n: number) => `artistic.cell:{"n":${n}} (F${n})`;

const sheet = (
  program: string,
  performance: Record<string, unknown> = {},
  rules: RulesProfile = KATA
) => (
  <JudgeSheet
    competitionId="c1"
    performance={
      {
        performanceId: 'p1',
        title: 'Dulon',
        order: 1,
        ballots: [],
        score: null,
        declared,
        ...performance,
      } as never
    }
    judgeId="J1"
    program={program as never}
    profile={{ ...rulesScaleOf(rules), programs: ['run1', 'run2'] } as never}
    run={run as never}
  />
);
/** Feuille chargée à la demande : attendre son premier bouton de cellule. */
const open = async (...args: Parameters<typeof sheet>) => {
  const view = render(sheet(...args));
  await screen.findByRole('button', { name: 'artistic.kata_validate_cell' });
  return view;
};
const current = () => document.querySelector('.artistic-sheet-current')!.textContent;
const pass = (n: number) =>
  within(screen.getByRole('group', { name: new RegExp(`^artistic.kata_pass:{"n":${n}}`) }));
const click = (el: HTMLElement) => fireEvent.click(el);
const button = (label: string | RegExp) => screen.getByRole('button', { name: label });
const sent = () => (run.mock.calls.slice(-1)[0] as unknown as [string, any])[1];
const clean = Array.from({ length: 6 }, () => ({ faults: {} }));
const pick = (group: string | RegExp, choice: string) =>
  click(within(screen.getByRole('group', { name: group })).getByRole('button', { name: choice }));

beforeEach(() => {
  run.mockReset();
  run.mockResolvedValue({ ballotVersion: 1 });
  ballot = { ballotVersion: 0, phrases: [], criteria: {}, cells: [] };
});

describe('passage 1', () => {
  it('ordre déclaré ; rien n’est envoyé avant la validation, puis cellule suivante', async () => {
    await open('run1');
    expect(current()).toBe(name(2));
    expect(screen.queryByText('artistic.kata_default_order')).toBeNull();
    click(pass(1).getByRole('button', { name: /deduction_form −1.5/ }));
    click(pass(1).getByRole('button', { name: /deduction_form −1.5 ×1/ }));
    click(pass(2).getByRole('button', { name: 'artistic.kata_missed' }));
    click(button('artistic.kata_rest_clean'));
    expect(run).not.toHaveBeenCalled();
    click(button('artistic.kata_validate_cell'));
    expect(sent()).toMatchObject({ program: 'run1', judgeId: 'J1', phrases: [], criteria: {} });
    expect(sent().cells).toEqual([
      { cellId: 'c2', passes: [{ faults: { form: 2 } }, { missed: true }, {}, {}, {}, {}] },
    ]);
    await waitFor(() => expect(current()).toBe(name(1)));
  });

  it('faute retirée ; cellule incomplète validée : on y reste', async () => {
    await open('run1');
    click(pass(1).getByRole('button', { name: /deduction_form/ }));
    click(pass(1).getByRole('button', { name: /kata_remove_fault/ }));
    expect(pass(1).getByRole('button', { name: 'artistic.kata_clean' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    click(button('artistic.kata_validate_cell'));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(sent().cells[0].passes.slice(1)).toEqual(Array(5).fill(null));
    await waitFor(() => expect(button('artistic.kata_validate_cell')).toBeDisabled());
    expect(current()).toBe(name(2));
  });

  it('autre écriture, autre cellule et refus gardent les choix non validés', async () => {
    const { rerender } = await open('run1');
    click(pass(1).getByRole('button', { name: 'artistic.kata_missed' }));
    // Une autre écriture : bulletin relu, sans ces choix
    ballot = {
      ballotVersion: 2,
      phrases: [],
      criteria: {},
      cells: [{ cellId: 'c3', passes: clean }],
    };
    rerender(sheet('run1'));
    const missed = () => pass(1).getByRole('button', { name: 'artistic.kata_missed' });
    expect(missed()).toHaveAttribute('aria-pressed', 'true');
    click(button(/n":3} \(F3\)/));
    click(button(/n":2} \(F2\)/));
    expect(missed()).toHaveAttribute('aria-pressed', 'true');
    run.mockResolvedValueOnce(null);
    click(button('artistic.kata_validate_cell'));
    await waitFor(() => expect(button('artistic.kata_validate_cell')).toBeEnabled());
    expect(missed()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('F2');
    // La cellule relue part avec la cellule validée, dans l'ordre de la feuille
    expect(sent().cells.map((c: CellMark) => c.cellId)).toEqual(['c2', 'c3']);
  });

  it('envoi en cours : un second clic n’envoie rien', async () => {
    let done: (v: unknown) => void = () => {};
    run.mockReturnValueOnce(new Promise(resolve => (done = resolve)));
    await open('run1');
    click(pass(1).getByRole('button', { name: 'artistic.kata_missed' }));
    click(button('artistic.kata_validate_cell'));
    click(button('artistic.kata_validate_cell'));
    expect(run).toHaveBeenCalledTimes(1);
    expect(button('artistic.kata_validate_cell')).toBeDisabled();
    done({ ballotVersion: 1 });
    await waitFor(() =>
      expect(pass(1).getByRole('button', { name: 'artistic.kata_clean' })).toBeEnabled()
    );
  });

  it('saisie identique au bulletin : rien à renvoyer', async () => {
    ballot = {
      ballotVersion: 1,
      phrases: [],
      criteria: {},
      cells: [{ cellId: 'c2', passes: clean }],
    };
    await open('run1');
    click(pass(1).getByRole('button', { name: 'artistic.kata_missed' }));
    expect(button('artistic.kata_validate_cell')).toBeEnabled();
    click(pass(1).getByRole('button', { name: 'artistic.kata_clean' }));
    expect(button('artistic.kata_validate_cell')).toBeDisabled();
  });

  it('bulletin pas encore lu : aucun envoi possible', async () => {
    ballot = null;
    await open('run1');
    expect(pass(1).getByRole('button', { name: 'artistic.kata_clean' })).toBeDisabled();
  });

  it('clôture : bulletin complet et aucun choix en attente', async () => {
    const run1 = { judges: [{ judgeId: 'J1', status: 'complete', total: 75 }] };
    await open('run1', { run1 });
    expect(screen.getByText(/N1 75\.00\/75/)).toBeInTheDocument();
    expect(button('artistic.close_ballot')).toBeEnabled();
    click(pass(1).getByRole('button', { name: 'artistic.kata_missed' }));
    expect(button('artistic.close_ballot')).toBeDisabled();
    click(pass(1).getByRole('button', { name: 'artistic.clear_phrase' }));
    click(button('artistic.close_ballot'));
    click(button('artistic.confirm'));
    expect(run).toHaveBeenCalledWith('closeArtisticBallot', {
      competitionId: 'c1',
      performanceId: 'p1',
      program: 'run1',
      judgeId: 'J1',
    });
  });
});

describe('passage 2', () => {
  const link = /^artistic.kata_connection/;

  it('une rangée par critère, connexion déclarée seulement ; second appui : retiré', async () => {
    await open('run2');
    pick('artistic.criterion_fluidity /10', '8');
    pick('artistic.criterion_interpretation /10', '7');
    pick('artistic.criterion_focus /5', '4');
    pick('artistic.criterion_focus /5', '4');
    pick('artistic.criterion_focus /5', '3');
    pick(link, '-1');
    click(button('artistic.kata_validate_cell'));
    expect(sent().cells).toEqual([
      { cellId: 'c2', marks: { fluidity: 8, interpretation: 7, focus: 3 }, connection: -1 },
    ]);
    await waitFor(() => expect(current()).toBe(name(1)));
    expect(screen.queryByRole('group', { name: link })).toBeNull();
  });

  it('non évalué : une réponse, envoyée comme telle', async () => {
    await open('run2');
    pick(link, 'artistic.kata_not_assessed');
    click(button('artistic.kata_validate_cell'));
    expect(sent().cells[0].connection).toBe('not_assessed');
  });

  it('règlement sans connexion, ou formes inutilisables : aucune connexion à noter', async () => {
    const { unmount } = await open('run2', {}, PLAIN);
    expect(screen.queryByRole('group', { name: link })).toBeNull();
    unmount();
    await open('run2', { declared: { cells: declared.cells.slice(1) } });
    expect(current()).toBe(name(1));
    expect(screen.getByText('artistic.kata_default_order')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: link })).toBeNull();
  });

  it('copie personnalisée : libellés du règlement', async () => {
    await open('run2', {}, personalRulesCopy(KATA, 'club'));
    expect(current()).toBe('Cellule 2 — Forme 2');
    expect(
      screen.getByRole('group', { name: 'Fluidité, rythme et intensité /10' })
    ).toBeInTheDocument();
  });
});
