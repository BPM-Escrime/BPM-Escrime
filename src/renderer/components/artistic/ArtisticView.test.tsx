// @vitest-environment jsdom
/**
 * Écran artistique (docs/adr/0088) : client du contrat, aucune règle de calcul ; aiguillage de
 * l'épreuve selon son journal ; clés de traduction présentes.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import fr from '../../locales/fr.json';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

const run = vi.fn(async () => ({}));
const useArtisticState = vi.fn();
const useIsArtistic = vi.fn();
vi.mock('../../hooks/useArtisticState', () => ({
  useArtisticState: (...a: unknown[]) => useArtisticState(...a),
  useIsArtistic: (...a: unknown[]) => useIsArtistic(...a),
}));
vi.mock('../Skeleton', () => ({ CompetitionViewSkeleton: () => <div>skeleton</div> }));

import ArtisticView from './ArtisticView';
import ArtisticGate from './ArtisticGate';

const competition = { id: 'c1', title: 'Chorégraphies' } as never;

const perf = (over: object = {}) => ({
  performanceId: 'p1',
  title: 'Duel des sabres',
  order: 1,
  fencerIds: [],
  status: 'planned',
  nextStatus: 'called',
  ballots: [],
  penalties: [],
  score: { status: 'complete', final: 25, penalty: 1, judges: [], dropped: [] },
  ...over,
});

const stateOf = (over: object = {}) => ({
  state: {
    profile: { profileId: 'laser-asl-ffe-2026-2027' },
    jury: { judgeIds: ['J1', 'J2'], presidentId: 'J1' },
    performances: [perf()],
    ranking: [{ id: 'p1', rank: 1, final: 25, juryRequired: false }],
    ...over,
  },
  profiles: [
    {
      id: 'laser-asl-ffe-2026-2027',
      label: 'Laser 2026-2027',
      programs: ['single'],
      artisticCriteria: ['story', 'scenography', 'space', 'harmony', 'interpretation'],
      unconfirmed: ['extremes_removal'],
    },
  ],
  run,
});

beforeEach(() => {
  run.mockClear();
  useArtisticState.mockReturnValue(stateOf());
});

describe('ArtisticView', () => {
  it('affiche profil, prestation, note et classement du moteur', () => {
    render(<ArtisticView competition={competition} />);
    expect(screen.getByText('Laser 2026-2027', { exact: false })).toBeInTheDocument();
    expect(screen.getAllByText('Duel des sabres').length).toBeGreaterThan(0);
    expect(screen.getAllByText('25.00').length).toBeGreaterThan(0);
    expect(screen.getByText(/artistic.provisional/)).toBeInTheDocument();
  });

  it('avance l’état par la commande du contrat', () => {
    render(<ArtisticView competition={competition} />);
    fireEvent.click(screen.getByText('artistic.status_called'));
    expect(run).toHaveBeenCalledWith('changeArtisticPerformanceStatus', {
      competitionId: 'c1',
      performanceId: 'p1',
      status: 'called',
    });
  });

  it('bulletin : note vide envoyée à null (jamais zéro), critères du profil', async () => {
    render(<ArtisticView competition={competition} />);
    fireEvent.change(screen.getByLabelText('artistic.performances', { selector: 'select' }), {
      target: { value: 'p1' },
    });
    fireEvent.change(screen.getByLabelText('artistic.judge'), { target: { value: 'J1' } });
    fireEvent.change(screen.getByLabelText('artistic.mark'), { target: { value: '7,5' } });
    fireEvent.click(screen.getByText('artistic.add_phrase'));
    fireEvent.click(screen.getByText('artistic.submit_ballot'));
    await waitFor(() => expect(run).toHaveBeenCalled());
    const [name, input] = run.mock.calls[0] as unknown as [string, any];
    expect(name).toBe('submitArtisticBallot');
    expect(input.program).toBe('single');
    expect(input.phrases.map((p: any) => p.mark)).toEqual([7.5, null]);
    expect(Object.keys(input.criteria)).toEqual([
      'story',
      'scenography',
      'space',
      'harmony',
      'interpretation',
    ]);
    expect(Object.values(input.criteria).every(v => v === null)).toBe(true);
  });

  it('jury composé J1..Jn par la commande', () => {
    render(<ArtisticView competition={competition} />);
    fireEvent.click(screen.getByText('artistic.compose_jury'));
    expect(run).toHaveBeenCalledWith('composeArtisticJury', {
      competitionId: 'c1',
      judgeIds: ['J1', 'J2', 'J3', 'J4', 'J5'],
      presidentId: 'J1',
    });
  });
});

describe('ArtisticView : pénalité', () => {
  it('décision envoyée par decideArtisticPenalty', async () => {
    render(<ArtisticView competition={competition} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'artistic.performances' }), {
      target: { value: 'p1' },
    });
    fireEvent.change(screen.getByLabelText('artistic.penalty_points'), { target: { value: '2' } });
    fireEvent.click(screen.getByText('artistic.decide_penalty'));
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith('decideArtisticPenalty', {
        competitionId: 'c1',
        performanceId: 'p1',
        points: 2,
      })
    );
  });
});

describe('ArtisticGate', () => {
  it('lecture en cours : squelette ; sportive : écran sportif ; artistique : écran artistique', async () => {
    useIsArtistic.mockReturnValue(null);
    const { rerender } = render(
      <ArtisticGate competition={competition}>
        <div>sport</div>
      </ArtisticGate>
    );
    expect(screen.getByText('skeleton')).toBeInTheDocument();
    useIsArtistic.mockReturnValue(false);
    rerender(
      <ArtisticGate competition={competition}>
        <div>sport</div>
      </ArtisticGate>
    );
    expect(screen.getByText('sport')).toBeInTheDocument();
    useIsArtistic.mockReturnValue(true);
    rerender(
      <ArtisticGate competition={competition}>
        <div>sport</div>
      </ArtisticGate>
    );
    await waitFor(() => expect(screen.getByText(/Laser 2026-2027/)).toBeInTheDocument());
    expect(screen.queryByText('sport')).toBeNull();
  });
});

describe('traductions', () => {
  it('toutes les clés utilisées par l’écran existent en français', () => {
    const keys = Object.keys((fr as any).artistic);
    for (const k of [
      'format',
      'jury',
      'performances',
      'ballot',
      'ranking',
      'status_planned',
      'status_published',
      'program_free',
      'criterion_story',
      'criterion_physical',
      'difficulty_advanced',
    ]) {
      expect(keys).toContain(k);
    }
  });
});
