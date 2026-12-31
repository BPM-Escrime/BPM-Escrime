// @vitest-environment jsdom
/**
 * Feuille de juge (EA-09 #2312, docs/adr/0088) : saisie immédiate, phrase suivante automatique,
 * modification d'une phrase passée, phrase manquante, critères, doublons.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k),
  }),
}));

let ballot: unknown = { ballotVersion: 0, phrases: [], criteria: {} };
vi.mock('../../hooks/useArtisticState', () => ({
  useArtisticBallot: () => ballot,
}));

import JudgeSheet from './JudgeSheet';

const run = vi.fn(async () => ({ ballotVersion: 1 }));

const profile = {
  id: 'laser-asl-ffe-2026-2027',
  programs: ['single'],
  artisticCriteria: ['story', 'scenography'],
  difficultyCoefficients: { simple: 0.8, complex: 0.9, advanced: 1 },
  phraseMax: 10,
  artisticCriterionMax: 10,
} as never;

const performance = (score: object | null = null, ballots: object[] = []) =>
  ({
    performanceId: 'p1',
    title: 'Duel',
    order: 2,
    ballots,
    score,
  }) as never;

const setup = (score: object | null = null, ballots: object[] = []) =>
  render(
    <JudgeSheet
      competitionId="c1"
      performance={performance(score, ballots)}
      judgeId="J1"
      program="single"
      profile={profile}
      run={run as never}
    />
  );

const sent = (i = run.mock.calls.length - 1) => (run.mock.calls[i] as unknown as [string, any])[1];
const mark = (n: number) => fireEvent.click(screen.getByRole('button', { name: String(n) }));
const phrasesOf = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    phraseId: `p${i + 1}`,
    difficulty: 'simple',
    mark: i % 10,
  }));

beforeEach(() => {
  run.mockClear();
  ballot = { ballotVersion: 0, phrases: [], criteria: {} };
});

describe('JudgeSheet', () => {
  it('20 phrases notées à la suite, sans saisir de numéro ; la suivante s’affiche seule', async () => {
    setup();
    for (let i = 1; i <= 20; i++) {
      expect(screen.getByText(`artistic.sheet_next:{"n":${i}}`)).toBeInTheDocument();
      mark(7);
      await waitFor(() => expect(run).toHaveBeenCalledTimes(i));
    }
    expect(sent().phrases).toHaveLength(20);
    expect(sent().phrases[19]).toEqual({ phraseId: 'p20', difficulty: 'simple', mark: 7 });
    expect(await screen.findByText('artistic.sheet_next:{"n":21}')).toBeInTheDocument();
  });

  it('difficulté choisie appliquée à la phrase notée', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /artistic.difficulty_advanced/ }));
    mark(9);
    await waitFor(() => expect(run).toHaveBeenCalled());
    expect(sent().phrases[0]).toEqual({ phraseId: 'p1', difficulty: 'advanced', mark: 9 });
  });

  it('modifier la phrase 3 après la 12 : phrases 4–12 intactes, retour à la 13', async () => {
    ballot = { ballotVersion: 1, phrases: phrasesOf(12), criteria: {} };
    setup();
    expect(screen.getByText('artistic.sheet_next:{"n":13}')).toBeInTheDocument();
    fireEvent.click(screen.getAllByText('artistic.edit_phrase')[2]);
    expect(screen.getByText('artistic.sheet_editing:{"n":3}')).toBeInTheDocument();
    mark(9);
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    const out = sent().phrases;
    expect(out[2].mark).toBe(9);
    expect(out.slice(3)).toEqual(phrasesOf(12).slice(3));
    expect(await screen.findByText('artistic.sheet_next:{"n":13}')).toBeInTheDocument();
  });

  it('effacer une autre phrase ne ferme pas la modification en cours', async () => {
    ballot = { ballotVersion: 1, phrases: phrasesOf(12), criteria: {} };
    setup();
    fireEvent.click(screen.getAllByText('artistic.edit_phrase')[2]);
    fireEvent.click(screen.getAllByText('artistic.clear_phrase')[4]);
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(screen.getByText('artistic.sheet_editing:{"n":3}')).toBeInTheDocument();
  });

  it('changer la difficulté d’une phrase passée sans toucher à sa note', async () => {
    ballot = { ballotVersion: 1, phrases: phrasesOf(3), criteria: {} };
    setup();
    fireEvent.click(screen.getAllByText('artistic.edit_phrase')[1]);
    fireEvent.click(screen.getByRole('button', { name: /artistic.difficulty_complex/ }));
    await waitFor(() => expect(run).toHaveBeenCalled());
    expect(sent().phrases[1]).toEqual({ phraseId: 'p2', difficulty: 'complex', mark: 1 });
  });

  it('zéro saisi ≠ phrase manquante ≠ pas encore noté', async () => {
    setup();
    mark(0);
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(sent().phrases[0]).toEqual({ phraseId: 'p1', difficulty: 'simple', mark: 0 });
    expect(sent().phrases[0].missing).toBeUndefined();
  });

  it('phrase manquante : confirmation, zéro annoté, annulation sans envoi, retrait possible', async () => {
    setup();
    fireEvent.click(screen.getByText('artistic.missing_phrase'));
    fireEvent.click(screen.getByText('artistic.cancel'));
    expect(run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('artistic.missing_phrase'));
    fireEvent.click(screen.getByText('artistic.confirm'));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(sent().phrases[0]).toEqual({
      phraseId: 'p1',
      difficulty: 'simple',
      mark: 0,
      missing: true,
    });
    expect(screen.getByText(/artistic.missing_tag/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('artistic.clear_phrase'));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(2));
    expect(sent().phrases[0].mark).toBeNull();
    expect(sent().phrases[0].missing).toBeUndefined();
  });

  it('double clic : une seule commande, pas de phrase en double', async () => {
    setup();
    mark(7);
    mark(7);
    await waitFor(() => expect(run).toHaveBeenCalled());
    expect(run).toHaveBeenCalledTimes(1);
    expect(sent().phrases).toHaveLength(1);
  });

  it('même feuille renvoyée : aucune commande', async () => {
    ballot = { ballotVersion: 1, phrases: phrasesOf(2), criteria: {} };
    setup();
    fireEvent.click(screen.getAllByText('artistic.edit_phrase')[1]);
    mark(1);
    await new Promise(r => setTimeout(r, 10));
    expect(run).not.toHaveBeenCalled();
  });

  it('refus du moteur : la feuille revient à l’état confirmé', async () => {
    run.mockResolvedValueOnce(null as never);
    setup();
    mark(5);
    await waitFor(() => expect(run).toHaveBeenCalled());
    expect(await screen.findByText('artistic.sheet_next:{"n":1}')).toBeInTheDocument();
  });

  it('critères : vide = null, valeur envoyée à la sortie du champ, hors barème refusée', async () => {
    setup();
    const story = screen.getByLabelText(/artistic.criterion_story/);
    fireEvent.change(story, { target: { value: '11' } });
    fireEvent.blur(story);
    expect(run).not.toHaveBeenCalled();
    fireEvent.change(story, { target: { value: '8,5' } });
    fireEvent.blur(story);
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(sent().criteria).toEqual({ story: 8.5, scenography: null });
  });

  it('autre note décimale dans le barème', async () => {
    setup();
    fireEvent.change(screen.getByLabelText('artistic.mark_other'), { target: { value: '7,25' } });
    fireEvent.click(screen.getByText('artistic.mark_validate'));
    await waitFor(() => expect(run).toHaveBeenCalled());
    expect(sent().phrases[0].mark).toBe(7.25);
    fireEvent.change(screen.getByLabelText('artistic.mark_other'), { target: { value: '12' } });
    expect(screen.getByText('artistic.mark_validate')).toBeDisabled();
  });

  it('sous-total et complétude lus du moteur', () => {
    setup({
      status: 'incomplete',
      judges: [
        {
          judgeId: 'J1',
          status: 'incomplete',
          missing: ['criterion:story'],
          n1: 7.2,
          n2: null,
          total: null,
        },
      ],
    });
    expect(screen.getByText(/N1 7\.20/)).toBeInTheDocument();
    expect(screen.getByText(/criterion:story/)).toBeInTheDocument();
  });

  const complete = {
    status: 'complete',
    judges: [{ judgeId: 'J1', status: 'complete', missing: [], n1: 7, n2: 8, total: 22 }],
  };
  const stored = (closed: boolean) => [
    { program: 'single', judgeId: 'J1', ballotVersion: 2, closed },
  ];

  it('clôture : impossible tant que le bulletin est incomplet', () => {
    setup({
      status: 'incomplete',
      judges: [
        {
          judgeId: 'J1',
          status: 'incomplete',
          missing: ['phrases'],
          n1: null,
          n2: null,
          total: null,
        },
      ],
    });
    expect(screen.getByText('artistic.close_ballot')).toBeDisabled();
  });

  it('clôture : confirmation, commande, annulation sans envoi', async () => {
    ballot = { ballotVersion: 2, closed: false, phrases: phrasesOf(2), criteria: {} };
    setup(complete, stored(false));
    fireEvent.click(screen.getByText('artistic.close_ballot'));
    fireEvent.click(screen.getByText('artistic.cancel'));
    expect(run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('artistic.close_ballot'));
    fireEvent.click(screen.getByText('artistic.confirm'));
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(run).toHaveBeenCalledWith('closeArtisticBallot', {
      competitionId: 'c1',
      performanceId: 'p1',
      program: 'single',
      judgeId: 'J1',
    });
  });

  it('bulletin clôturé : annoncé sans bouton ; une correction reste possible', async () => {
    ballot = { ballotVersion: 2, closed: true, phrases: phrasesOf(2), criteria: {} };
    setup(complete, stored(true));
    expect(screen.getByText('artistic.ballot_closed:{"v":2}')).toBeInTheDocument();
    expect(screen.queryByText('artistic.close_ballot')).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByText('artistic.edit_phrase')[0]);
    mark(9);
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect((run.mock.calls[0] as unknown as [string])[0]).toBe('submitArtisticBallot');
  });
});

describe('règlement personnalisé (docs/adr/0125 § 5)', () => {
  const custom = {
    id: 'club',
    programs: ['technique', 'free'],
    artisticCriteria: ['scenario', 'energy'],
    difficultyCoefficients: { simple: 0.8, complex: 0.9, advanced: 1 },
    difficultyLabels: { simple: 'Facile', complex: 'Moyenne', advanced: 'Haute' },
    phraseMax: 10,
    artisticCriterionMax: 10,
    phraseMarks: { technique: { max: 10, step: 0.5 }, free: { max: 5, step: 1 } },
    criteria: [
      { id: 'scenario', label: 'Récit', max: 10 },
      { id: 'energy', label: 'Énergie', max: 4, step: 1 },
    ],
  } as never;
  const sheet = () =>
    render(
      <JudgeSheet
        competitionId="c1"
        performance={performance()}
        judgeId="J1"
        program="free"
        profile={custom}
        run={run as never}
      />
    );

  it('libellés du règlement ; barème de phrase propre au programme', () => {
    sheet();
    expect(screen.getByRole('button', { name: 'Facile ×0.8' })).toBeInTheDocument();
    expect(screen.getByLabelText('Récit /10')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '5' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '6' })).toBeNull();
    const validate = screen.getByText('artistic.mark_validate').closest('button');
    const other = screen.getByLabelText('artistic.mark_other');
    fireEvent.change(other, { target: { value: '2,5' } });
    expect(validate).toBeDisabled();
    fireEvent.change(other, { target: { value: '3' } });
    expect(validate).toBeEnabled();
  });

  it('critère hors de son barème ou de son pas : non envoyé', async () => {
    sheet();
    const energy = screen.getByLabelText('Énergie /4');
    for (const value of ['5', '2,5']) {
      fireEvent.change(energy, { target: { value } });
      fireEvent.blur(energy);
      expect(energy).toHaveValue('');
    }
    expect(run).not.toHaveBeenCalled();
    fireEvent.change(energy, { target: { value: '4' } });
    fireEvent.blur(energy);
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(sent().criteria).toEqual({ scenario: null, energy: 4 });
  });
});

describe('difficulté déclarée par la chorégraphie (docs/adr/0089 § 3)', () => {
  const declared = {
    phraseList: [
      { difficulty: 'advanced', program: 'free' },
      { difficulty: 'complex', program: null },
    ],
  };
  const sheet = (program: 'single' | 'technique', extra: object) =>
    render(
      <JudgeSheet
        competitionId="c1"
        performance={{ ...(performance() as object), ...extra } as never}
        judgeId="J1"
        program={program}
        profile={profile}
        run={run as never}
      />
    );
  const hint = (level: string) => `artistic.declared_difficulty:{"level":"artistic.${level}"}`;

  it('affichée pour la phrase à noter, jamais posée à la place du juge', async () => {
    sheet('single', { declared });
    expect(screen.getByText(hint('difficulty_advanced'))).toBeInTheDocument();
    mark(7);
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(sent().phrases[0].difficulty).toBe('simple');
    expect(await screen.findByText(hint('difficulty_complex'))).toBeInTheDocument();
  });

  it('phrases du programme affiché seulement ; rien sans déclaration', () => {
    const { unmount } = sheet('technique', { declared });
    expect(screen.getByText(hint('difficulty_complex'))).toBeInTheDocument();
    unmount();
    sheet('single', {});
    expect(screen.queryByText(/declared_difficulty/)).toBeNull();
  });
});
