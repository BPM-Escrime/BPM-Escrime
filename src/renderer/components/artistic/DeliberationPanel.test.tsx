// @vitest-environment jsdom
/**
 * Panneau de délibération (EA-11 #2314, docs/adr/0090) : signalement par commande, décision
 * bloquée sous le seuil, compteurs séparés, notes masquées, réouverture d'une prestation validée.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k),
  }),
}));

let delib: unknown = null;
vi.mock('../../hooks/useArtisticState', () => ({
  useArtisticDeliberation: () => delib,
}));

import DeliberationPanel from './DeliberationPanel';

const run = vi.fn(async () => ({}));
const incident = (o: object = {}) => ({
  incidentId: 'inc:single:p1:involuntary_contact',
  program: 'single',
  phraseId: 'p1',
  reason: 'involuntary_contact',
  color: 'yellow',
  elapsedMs: 65000,
  status: 'proposed',
  authors: ['j1'],
  reports: 1,
  supporters: 1,
  vote: null,
  thresholdMet: false,
  proposed: { points: 0.5, eliminated: false },
  ruling: null,
  ...o,
});
const base = (o: object = {}) => ({
  performanceId: 'p1',
  status: 'deliberating',
  formula: 'laser_nfj_2n1_n2',
  juryCount: 3,
  threshold: 2,
  viewerRestricted: false,
  open: true,
  canReopen: false,
  reasons: [{ code: 'involuntary_contact', color: 'yellow', points: 0.5, eliminates: false }],
  judges: [
    { judgeId: 'j1', isPresident: true, ballots: [], scores: [] },
    { judgeId: 'j2', isPresident: false, ballots: [], scores: null },
  ],
  incidents: [incident()],
  counters: { reported: 1, validatedPoints: 0, eliminated: false, final: 24, provisional: false },
  ...o,
});
const setup = () =>
  render(
    <DeliberationPanel
      competitionId="c1"
      performance={{ performanceId: 'p1' } as never}
      program="single"
      judges={['j1', 'j2', 'j3']}
      run={run as never}
    />
  );
const last = () => run.mock.calls[run.mock.calls.length - 1] as unknown as [string, any];

describe('DeliberationPanel', () => {
  it('notes masquées : message du juge, ou du président qui ne note pas (ADR-0127 § 8)', () => {
    delib = base({ viewerRestricted: true });
    const { unmount } = setup();
    expect(screen.getByRole('note')).toHaveTextContent(/^artistic.independence_hidden$/);
    unmount();
    const judges = [{ judgeId: 'j1', isPresident: false, ballots: [], scores: null }];
    delib = base({ viewerRestricted: true, judges });
    render(
      <DeliberationPanel
        competitionId="c1"
        performance={{ performanceId: 'p1' } as never}
        program="single"
        judges={['P']}
        variant="president"
        run={run as never}
      />
    );
    expect(screen.getByRole('note')).toHaveTextContent(/^artistic.independence_hidden_silent$/);
  });

  it('signale un carton par la commande, sans points', () => {
    delib = base();
    setup();
    fireEvent.change(screen.getByLabelText('artistic.report_time'), { target: { value: '1:05' } });
    fireEvent.submit(screen.getByRole('form'));
    const [name, input] = last();
    expect(name).toBe('reportArtisticPenalty');
    expect(input).toMatchObject({
      authorId: 'j1',
      color: 'yellow',
      elapsedMs: 65000,
      reason: 'involuntary_contact',
      phraseId: null,
    });
    expect(input.points).toBeUndefined();
  });

  it('« 3 » désigne la phrase p3 de la tablette : un seul incident (ADR-0090 § 2)', () => {
    delib = base();
    setup();
    const phraseIdOf = (value: string) => {
      fireEvent.change(screen.getByLabelText('artistic.report_phrase'), { target: { value } });
      fireEvent.submit(screen.getByRole('form'));
      return last()[1].phraseId;
    };
    expect(phraseIdOf(' 3 ')).toBe('p3');
    expect(phraseIdOf('p3')).toBe('p3');
  });

  it('le seuil compte les juges distincts, pas les signalements', () => {
    delib = base({ incidents: [incident({ reports: 2, authors: ['j1'] })] });
    setup();
    expect(screen.getByText('1/2')).toBeInTheDocument();
  });

  it('motif libre : points saisis envoyés, champ vide : aucun point envoyé', () => {
    delib = base({
      incidents: [incident({ thresholdMet: true, reason: 'other', proposed: null })],
    });
    setup();
    fireEvent.click(screen.getByText('artistic.accept'));
    expect(last()[1].points).toBeUndefined();
    fireEvent.change(screen.getByLabelText('artistic.penalty_points'), {
      target: { value: '1,5' },
    });
    fireEvent.click(screen.getByText('artistic.accept'));
    expect(last()[1].points).toBe(1.5);
  });

  it('accepter est bloqué sous le seuil ; compteurs séparés ; notes masquées', () => {
    delib = base();
    setup();
    expect(screen.getByText('artistic.accept').closest('button')).toBeDisabled();
    expect(screen.getByTestId('cards-reported')).toHaveTextContent('1');
    expect(screen.getByTestId('penalties-validated')).toHaveTextContent('0.00');
    expect(screen.getByTestId('final-score')).toHaveTextContent('24.00');
    expect(screen.getByText('artistic.hidden')).toBeInTheDocument();
  });

  it('seuil atteint : accepter et rejeter envoient une décision de l’autorité', () => {
    delib = base({ incidents: [incident({ thresholdMet: true, reports: 2 })] });
    setup();
    fireEvent.click(screen.getByText('artistic.accept'));
    expect(last()[0]).toBe('decideArtisticIncident');
    expect(last()[1]).toMatchObject({ accepted: true, authorityId: 'dt' });
    fireEvent.click(screen.getByText('artistic.reject'));
    expect(last()[1]).toMatchObject({ accepted: false });
  });

  it('prestation validée : plus de saisie, réouverture proposée', () => {
    delib = base({ status: 'validated', open: false, canReopen: true, incidents: [] });
    setup();
    expect(screen.queryByRole('form')).toBeNull();
    fireEvent.change(screen.getByLabelText('artistic.reopen_reason'), {
      target: { value: 'protest' },
    });
    fireEvent.click(screen.getByText('artistic.reopen'));
    expect(last()[0]).toBe('reopenArtisticPerformance');
    expect(last()[1]).toMatchObject({ reasonCode: 'protest' });
  });

  it('variante président : décide les incidents, ouvre un vote, mais ni signalement ni réouverture (ADR-0098 § 4)', () => {
    delib = base({
      status: 'deliberating',
      canReopen: true,
      incidents: [incident({ thresholdMet: true, reports: 2 })],
    });
    render(
      <DeliberationPanel
        competitionId="c1"
        performance={{ performanceId: 'p1' } as never}
        program="single"
        judges={['j1']}
        authorityId="jury:j1"
        variant="president"
        run={run as never}
      />
    );
    expect(screen.queryByText('artistic.report_card')).toBeNull();
    expect(screen.queryByLabelText('artistic.card_color')).toBeNull();
    expect(screen.queryByText('artistic.reopen')).toBeNull();
    fireEvent.change(screen.getByLabelText('artistic.report_phrase'), { target: { value: '2' } });
    fireEvent.submit(screen.getByRole('form', { name: 'artistic.vote_open' }));
    expect(last()).toEqual([
      'openArtisticVote',
      {
        competitionId: 'c1',
        performanceId: 'p1',
        program: 'single',
        phraseId: 'p2',
        reason: 'involuntary_contact',
      },
    ]);
    fireEvent.click(screen.getByText('artistic.accept'));
    expect(last()[0]).toBe('decideArtisticIncident');
    expect(last()[1]).toMatchObject({ accepted: true, authorityId: 'jury:j1' });
  });

  it('vote (ADR-0127 § 11) : décompte, juges comptés ; ouvert, ni rouvert ni accepté sous le seuil', () => {
    const vote = { open: true, tally: { for: 1, against: 2, abstain: 0 } };
    delib = base({ incidents: [incident({ authors: [], supporters: 1, vote })] });
    setup();
    const cell = screen.getByText(/artistic.vote_for 1/).closest('td')!;
    expect(cell).toHaveTextContent(
      '1/2 artistic.vote : artistic.vote_for 1, artistic.vote_against 2, artistic.vote_abstain 0'
    );
    expect(screen.getByText('artistic.accept').closest('button')).toBeDisabled();
    // Un seul « ouvrir » : le formulaire ; il refuse le même incident, accepte une autre phrase
    const form = screen.getByText('artistic.vote_open').closest('button')!;
    expect(form).toBeEnabled();
    fireEvent.change(screen.getByLabelText('artistic.report_phrase'), { target: { value: '1' } });
    expect(form).toBeDisabled();
  });

  it('vote : le poste porte la voix du juge choisi ; ouvert depuis un incident non accepté', () => {
    const open = { open: true, tally: { for: 0, against: 0, abstain: 0 } };
    delib = base({
      incidents: [
        incident({ vote: open }),
        incident({ incidentId: 'i2', phraseId: 'p2', status: 'rejected' }),
        incident({ incidentId: 'i3', phraseId: 'p3', status: 'accepted' }),
      ],
    });
    setup();
    fireEvent.change(screen.getByLabelText('artistic.judge'), { target: { value: 'j2' } });
    fireEvent.click(screen.getByText('artistic.vote_abstain (j2)'));
    expect(last()).toEqual([
      'castArtisticVote',
      {
        competitionId: 'c1',
        performanceId: 'p1',
        incidentId: 'inc:single:p1:involuntary_contact',
        judgeId: 'j2',
        choice: 'abstain',
      },
    ]);
    const buttons = screen.getAllByText('artistic.vote_open');
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[1]);
    expect(last()).toEqual([
      'openArtisticVote',
      {
        competitionId: 'c1',
        performanceId: 'p1',
        program: 'single',
        phraseId: 'p2',
        reason: 'involuntary_contact',
      },
    ]);
  });

  it('président qui note : « votez d’abord », accepter bloqué même au seuil ; poste inchangé', () => {
    const vote = { open: true, tally: null };
    delib = base({ incidents: [incident({ supporters: null, thresholdMet: true, vote })] });
    const { unmount } = render(
      <DeliberationPanel
        competitionId="c1"
        performance={{ performanceId: 'p1' } as never}
        program="single"
        judges={['j1']}
        variant="president"
        run={run as never}
      />
    );
    expect(screen.getByText(/artistic.vote_first/)).toBeInTheDocument();
    expect(screen.getByText('artistic.accept').closest('button')).toBeDisabled();
    expect(screen.getByText('artistic.reject').closest('button')).toBeEnabled();
    unmount();
    setup();
    expect(screen.queryByText(/artistic.vote_first/)).toBeNull();
    expect(screen.getByText('artistic.accept').closest('button')).toBeEnabled();
  });

  it('vote : décompte masqué par le moteur, aucun chiffre', () => {
    delib = base({
      incidents: [incident({ supporters: null, vote: { open: true, tally: null } })],
    });
    setup();
    expect(screen.getByText('artistic.vote').closest('td')).toHaveTextContent(
      /^—\/2 artistic.vote$/
    );
  });

  it('règlement personnalisé : ses propres libellés de motif (ADR-0125)', () => {
    delib = base({
      reasons: [
        { code: 'late', label: 'Retard au salut', color: 'yellow', points: 1, eliminates: false },
        { code: 'other', color: 'yellow', points: null, eliminates: false },
      ],
      incidents: [incident({ reason: 'late' })],
    });
    setup();
    expect(screen.getByRole('option', { name: 'Retard au salut' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'artistic.reason_other' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: /^Retard au salut/ })).toBeInTheDocument();
  });

  it('Kata : la cellule choisie dans la liste part comme phrase, incidents nommés par cellule', () => {
    delib = base({
      formula: 'kata_two_runs',
      incidents: [incident({ incidentId: 'i1', program: 'run1', phraseId: 'c2' })],
    });
    render(
      <DeliberationPanel
        competitionId="c1"
        performance={{ performanceId: 'p1' } as never}
        program="run1"
        judges={['j1', 'j2', 'j3']}
        cells={[{ id: 'c1' }, { id: 'c2' }]}
        run={run as never}
      />
    );
    expect(screen.queryByLabelText('artistic.report_phrase')).toBeNull();
    fireEvent.change(screen.getByLabelText('artistic.element_cell'), { target: { value: 'c1' } });
    fireEvent.submit(screen.getByRole('form'));
    expect(last()[1]).toMatchObject({ program: 'run1', phraseId: 'c1' });
    expect(
      screen.getByText(/\(artistic\.program_run1, artistic\.cell:\{"n":2\} \(F2\)\)/)
    ).toBeInTheDocument();
  });
});
