// @vitest-environment jsdom
/**
 * Carton signalé depuis la feuille du juge (docs/adr/0127 § 10) : motifs du barème, phrase ou cellule
 * à l'écran proposée, ses signalements à retirer ; la feuille garde ses choix non validés.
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
const { client } = vi.hoisted(() => ({ client: { query: vi.fn() } }));
vi.mock('../../api/BpmClientContext', () => ({ useBpmClient: () => client }));
vi.mock('../Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import {
  CLASSICAL_PENALTY_REASONS,
  KATA_LASER_2026_2027 as KATA,
  LASER_PENALTY_REASONS,
  rulesReasonsOf,
  rulesScaleOf,
} from '../../../shared/domain/artistic';
import JudgeSheet from './JudgeSheet';

const run = vi.fn(async (): Promise<unknown> => ({}));
let reports: object[] = [];
let votes: object[] = [];
const laser = {
  programs: ['single'],
  artisticCriteria: [],
  difficultyCoefficients: { simple: 0.8, complex: 0.9, advanced: 1 },
  phraseMax: 10,
  artisticCriterionMax: 10,
  reasons: LASER_PENALTY_REASONS,
};
const kata = {
  ...rulesScaleOf(KATA),
  programs: ['run1', 'run2'],
  reasons: rulesReasonsOf(KATA),
};

const element = (o: object = {}, status = 'running') => (
  <JudgeSheet
    competitionId="c1"
    performance={
      {
        performanceId: 'perf',
        title: 'Duel',
        order: 1,
        status,
        elements: [],
        ballots: [],
        score: null,
      } as never
    }
    judgeId="j2"
    program={'single' as never}
    profile={laser as never}
    run={run as never}
    compact
    {...(o as object)}
  />
);
const open = () => fireEvent.click(screen.getByRole('button', { name: /^artistic.report_card/ }));
const dialog = () => within(screen.getByRole('dialog', { name: 'artistic.report_card' }));
const send = () => dialog().getByRole('button', { name: 'artistic.report_send' });
const pick = (label: string, value: string) =>
  fireEvent.change(dialog().getByLabelText(label), { target: { value } });
const sent = () => run.mock.calls.slice(-1)[0] as unknown as [string, any];

beforeEach(() => {
  run.mockClear();
  run.mockResolvedValue({});
  reports = [];
  votes = [];
  client.query.mockImplementation(async () => ({
    ballotVersion: 1,
    closed: false,
    phrases: [{ phraseId: 'p1', difficulty: 'simple', mark: 5 }],
    criteria: {},
    reports,
    votes,
  }));
});

describe('carton signalé depuis la feuille (ADR-0127 § 10)', () => {
  it('motifs du barème ; phrase à l’écran proposée ; couleur du motif ; commande au nom du juge', async () => {
    render(element());
    await screen.findByText('artistic.sheet_next:{"n":2}');
    open();
    const options = within(dialog().getByLabelText('artistic.card_reason')).getAllByRole('option');
    expect(options.map(o => o.getAttribute('value'))).toEqual([
      '',
      ...LASER_PENALTY_REASONS.map(r => r.code),
    ]);
    expect(dialog().getByLabelText('artistic.report_phrase')).toHaveValue('p2');
    // Aucun motif par défaut : rien ne part par mégarde
    expect(send()).toBeDisabled();
    pick('artistic.card_reason', 'dangerous_execution');
    expect(dialog().getByRole('button', { name: 'artistic.color_red' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    fireEvent.click(send());
    expect(sent()).toEqual([
      'reportArtisticPenalty',
      {
        competitionId: 'c1',
        performanceId: 'perf',
        authorId: 'j2',
        program: 'single',
        phraseId: 'p2',
        color: 'red',
        reason: 'dangerous_execution',
      },
    ]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('phrase passée, hors phrase et autre couleur au choix', async () => {
    render(element());
    await screen.findByText('artistic.sheet_next:{"n":2}');
    open();
    pick('artistic.card_reason', 'late_call');
    pick('artistic.report_phrase', 'p1');
    fireEvent.click(dialog().getByRole('button', { name: 'artistic.color_black' }));
    fireEvent.click(send());
    expect(sent()[1]).toMatchObject({ phraseId: 'p1', color: 'black' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    open();
    pick('artistic.card_reason', 'late_call');
    pick('artistic.report_phrase', '');
    fireEvent.click(send());
    expect(sent()[1].phraseId).toBeNull();
  });

  it('refus du moteur : la boîte reste ouverte avec les choix', async () => {
    run.mockResolvedValue(null);
    render(element());
    open();
    pick('artistic.card_reason', 'late_call');
    fireEvent.click(send());
    await waitFor(() => expect(send()).toBeEnabled());
    expect(dialog().getByLabelText('artistic.card_reason')).toHaveValue('late_call');
  });

  it('seul motif du règlement : déjà choisi', () => {
    render(element({ profile: { ...laser, reasons: CLASSICAL_PENALTY_REASONS } }));
    open();
    expect(dialog().getByLabelText('artistic.card_reason')).toHaveValue('other');
    expect(send()).toBeEnabled();
  });

  it('ses signalements : comptés, retirés par lui, relus avec l’état sans toucher à la feuille', async () => {
    reports = [
      { reportId: 'rep_1', phraseId: 'p1', elapsedMs: null, color: 'yellow', reason: 'late_call' },
    ];
    const { rerender } = render(element());
    await screen.findByRole('button', { name: 'artistic.report_card (1)' });
    open();
    expect(dialog().getByRole('listitem')).toHaveTextContent(
      'artistic.color_yellow · artistic.reason_late_call (artistic.phrase_short 1)'
    );
    fireEvent.click(dialog().getByRole('button', { name: 'artistic.report_withdraw' }));
    expect(sent()).toEqual([
      'correctArtisticPenaltyReport',
      {
        competitionId: 'c1',
        performanceId: 'perf',
        authorId: 'j2',
        reportId: 'rep_1',
        withdrawn: true,
      },
    ]);
    reports = [];
    rerender(element());
    expect(await dialog().findByText('artistic.my_reports_none')).toBeInTheDocument();
  });

  it('prestation validée : plus de signalement ni de retrait', async () => {
    reports = [
      { reportId: 'rep_1', phraseId: null, elapsedMs: null, color: 'yellow', reason: 'late_call' },
    ];
    render(element({}, 'validated'));
    await screen.findByRole('button', { name: 'artistic.report_card (1)' });
    open();
    expect(dialog().queryByRole('button', { name: 'artistic.report_send' })).toBeNull();
    expect(dialog().queryByRole('button', { name: 'artistic.report_withdraw' })).toBeNull();
    expect(dialog().getByRole('listitem')).toHaveTextContent('artistic.report_phrase_off');
  });

  it('Kata : la cellule à l’écran ; les choix non validés restent', async () => {
    render(element({ profile: kata, program: 'run1' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'artistic.kata_clean' })).toBeEnabled()
    );
    fireEvent.click(screen.getByRole('button', { name: 'artistic.kata_clean' }));
    open();
    expect(dialog().getByLabelText('artistic.element_cell')).toHaveValue(kata.kata!.cells[0].id);
    pick('artistic.card_reason', kata.reasons[0].code);
    fireEvent.click(send());
    expect(sent()[1]).toMatchObject({ program: 'run1', phraseId: kata.kata!.cells[0].id });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText(/artistic.kata_unsaved/)).toBeInTheDocument();
  });

  it('élément annoncé : son identifiant', () => {
    const elements = ['e1', 'e2'].map(elementId => ({
      elementId,
      type: 'full_cell',
      cells: [4],
      baseValue: 2,
    }));
    render(
      element({
        profile: { ...laser, scoreFormulaId: 'laser_elements_art20', criterionStep: 0.5 },
        performance: {
          performanceId: 'perf',
          title: 'Solo',
          order: 1,
          status: 'running',
          elements,
          ballots: [],
          score: null,
        },
      })
    );
    fireEvent.click(screen.getByRole('button', { name: 'e2' }));
    open();
    expect(dialog().getByLabelText('artistic.report_phrase')).toHaveValue('e2');
  });

  it('vote ouvert (§ 11) : bouton à part, voix du juge, remplacée par la dernière ; aucun décompte', async () => {
    const vote = (o: object) => ({
      incidentId: 'inc:single:p1:late_call',
      program: 'single',
      phraseId: 'p1',
      reason: 'late_call',
      choice: null,
      ...o,
    });
    votes = [vote({}), vote({ incidentId: 'i2', program: 'technique', phraseId: null })];
    const { rerender } = render(element());
    fireEvent.click(await screen.findByRole('button', { name: 'artistic.vote (2)' }));
    const box = () => within(screen.getByRole('dialog', { name: 'artistic.vote' }));
    const row = () =>
      within(
        box().getByRole('group', { name: 'artistic.reason_late_call (artistic.phrase_short 1)' })
      );
    // Vote d'un autre programme que la feuille : nommé
    expect(
      box().getByRole('group', {
        name: 'artistic.reason_late_call (artistic.program_technique, artistic.report_phrase_off)',
      })
    ).toBeInTheDocument();
    for (const b of row().getAllByRole('button'))
      expect(b).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(row().getByRole('button', { name: 'artistic.vote_against' }));
    expect(sent()).toEqual([
      'castArtisticVote',
      {
        competitionId: 'c1',
        performanceId: 'perf',
        judgeId: 'j2',
        incidentId: 'inc:single:p1:late_call',
        choice: 'against',
      },
    ]);
    votes = [vote({ choice: 'against' })];
    rerender(element());
    await waitFor(() =>
      expect(row().getByRole('button', { name: 'artistic.vote_against' })).toHaveAttribute(
        'aria-pressed',
        'true'
      )
    );
    // Décision prise : le vote disparaît
    votes = [];
    rerender(element());
    expect(await box().findByText('artistic.vote_none')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^artistic.vote \(/ })).toBeNull();
  });

  it('écran du poste (hors tablette) : le carton reste à la délibération', () => {
    render(element({ compact: false }));
    expect(screen.queryByRole('button', { name: /^artistic.report_card/ })).toBeNull();
  });
});
