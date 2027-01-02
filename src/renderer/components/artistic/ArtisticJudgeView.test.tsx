// @vitest-environment jsdom
/**
 * Vue du juge sur tablette (docs/adr/0097 § 7) : sa seule feuille, la prestation à noter par
 * défaut, l'état d'envoi annoncé ; l'aiguillage selon la place dans le jury.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
const useArtisticState = vi.fn();
const useArtisticSeat = vi.fn();
const useIsArtistic = vi.fn();
vi.mock('../../hooks/useArtisticState', () => ({
  useArtisticState: (...a: unknown[]) => useArtisticState(...a),
  useArtisticSeat: (...a: unknown[]) => useArtisticSeat(...a),
  useIsArtistic: (...a: unknown[]) => useIsArtistic(...a),
}));
const useArtisticSync = vi.fn();
vi.mock('../../hooks/useArtisticSync', () => ({
  useArtisticSync: (...a: unknown[]) => useArtisticSync(...a),
}));
const sheet = vi.fn();
vi.mock('./JudgeSheet', () => ({
  default: (p: Record<string, unknown>) => {
    sheet(p);
    return <div data-testid="sheet">{String(p.judgeId)}</div>;
  },
}));
const deliberationPanel = vi.fn();
vi.mock('./DeliberationPanel', () => ({
  default: (p: Record<string, unknown>) => {
    deliberationPanel(p);
    return <div data-testid="deliberation">{String(p.variant)}</div>;
  },
}));
vi.mock('./ArtisticView', () => ({ default: () => <div>poste-complet</div> }));
vi.mock('../Skeleton', () => ({ CompetitionViewSkeleton: () => <div>skeleton</div> }));

import ArtisticJudgeView from './ArtisticJudgeView';
import ArtisticGate from './ArtisticGate';

const competition = { id: 'c1', title: 'Chorégraphies' } as never;
const perf = (performanceId: string, order: number, status: string) => ({
  performanceId,
  order,
  title: `P${order}`,
  status,
});
const profile = {
  id: 'laser-asl-ffe-2026-2027',
  programs: ['single'],
  artisticCriteria: [],
  phraseMax: 10,
  artisticCriterionMax: 10,
};
const stateOf = (performances: unknown[], jury: unknown = null) => ({
  state: { profile: { profileId: profile.id }, performances, jury },
  profiles: [profile],
  reload: vi.fn(),
  errorText: (e: unknown) => String(e),
});
const run = vi.fn();

beforeEach(() => {
  sheet.mockClear();
  deliberationPanel.mockClear();
  useArtisticSync.mockReturnValue({ run, state: 'synced' });
});

describe('ArtisticJudgeView', () => {
  it('ouvre la prestation en cours pour le juge lié, avec l’envoi à son nom', () => {
    useArtisticState.mockReturnValue(
      stateOf([perf('a', 1, 'validated'), perf('b', 2, 'running'), perf('c', 3, 'called')])
    );
    render(<ArtisticJudgeView competition={competition} judgeId="j2" president={false} />);
    expect(screen.getByTestId('sheet')).toHaveTextContent('j2');
    expect(sheet).toHaveBeenLastCalledWith(
      expect.objectContaining({
        judgeId: 'j2',
        competitionId: 'c1',
        run,
        // Tablette du juge : feuille sans défilement (ADR-0127 § 10)
        compact: true,
        performance: expect.objectContaining({ performanceId: 'b' }),
      })
    );
    expect(screen.queryByText('artistic.president')).toBeNull();
  });

  it('président-juge : garde sa feuille, signalé comme président', () => {
    useArtisticState.mockReturnValue(stateOf([perf('a', 1, 'running')]));
    render(<ArtisticJudgeView competition={competition} judgeId="j1" president />);
    expect(screen.getByTestId('sheet')).toHaveTextContent('j1');
    expect(screen.getByText(/artistic.president/)).toBeInTheDocument();
  });

  it('page du jury par code : le président a la délibération en variante « président », autorité à son nom', () => {
    useArtisticState.mockReturnValue(stateOf([perf('a', 1, 'running')]));
    render(<ArtisticJudgeView competition={competition} judgeId="j1" president deliberation />);
    expect(screen.getByTestId('deliberation')).toHaveTextContent('president');
    expect(deliberationPanel).toHaveBeenLastCalledWith(
      expect.objectContaining({ competitionId: 'c1', authorityId: 'jury:j1', run })
    );
  });

  it('président qui ne note pas : la délibération sans feuille de notes (ADR-0127 § 8)', () => {
    useArtisticState.mockReturnValue(
      stateOf([perf('a', 1, 'finished')], { judgeIds: ['j1', 'j2'], presidentId: 'P' })
    );
    render(<ArtisticJudgeView competition={competition} judgeId="P" president deliberation />);
    expect(screen.queryByTestId('sheet')).toBeNull();
    expect(screen.getByTestId('deliberation')).toHaveTextContent('president');
    expect(deliberationPanel).toHaveBeenLastCalledWith(
      expect.objectContaining({ authorityId: 'jury:P' })
    );
    expect(screen.getByText('artistic.president_silent')).toBeInTheDocument();
  });

  it('président qui ne note pas : choisit le programme où il ouvre un vote (ADR-0127 § 11)', () => {
    const s = stateOf([perf('a', 1, 'finished')], { judgeIds: ['j1'], presidentId: 'P' });
    useArtisticState.mockReturnValue({
      ...s,
      profiles: [{ ...profile, programs: ['technique', 'free'] }],
    });
    render(<ArtisticJudgeView competition={competition} judgeId="P" president deliberation />);
    fireEvent.change(screen.getByLabelText('artistic.program'), { target: { value: 'free' } });
    expect(deliberationPanel).toHaveBeenLastCalledWith(
      expect.objectContaining({ program: 'free' })
    );
  });

  describe('deux programmes : suit le passage (ADR-0127 § 6, ADR-0097 § 7)', () => {
    const two = (id: string, order: number, technique: string, free: string, byPassage = true) => ({
      ...perf(id, order, byPassage ? 'running' : technique),
      byPassage,
      passages: [
        { program: 'technique', order, rank: order, status: technique },
        { program: 'free', order, rank: order, status: free },
      ],
    });
    const show = (...performances: unknown[]) => {
      useArtisticState.mockReturnValue({
        ...stateOf(performances),
        profiles: [{ ...profile, programs: ['technique', 'free'] }],
      });
      return <ArtisticJudgeView competition={competition} judgeId="j2" president={false} />;
    };
    const shown = () => {
      const p = sheet.mock.lastCall![0];
      return `${p.performance.performanceId}:${p.program}`;
    };

    it('la prestation et le programme du passage en cours, puis du suivant', () => {
      const { rerender } = render(show(two('a', 1, 'finished', 'running'), perf('b', 2, 'x')));
      expect(shown()).toBe('a:free');
      rerender(show(two('a', 1, 'finished', 'finished'), two('b', 2, 'running', 'planned')));
      expect(shown()).toBe('b:technique');
    });

    it('un passage choisi par le juge n’est plus remplacé', () => {
      const { rerender } = render(show(two('a', 1, 'finished', 'running')));
      fireEvent.change(screen.getByLabelText('artistic.program'), {
        target: { value: 'technique' },
      });
      expect(shown()).toBe('a:technique');
      rerender(show(two('a', 1, 'finished', 'finished'), two('b', 2, 'finished', 'running')));
      expect(shown()).toBe('a:technique');
      fireEvent.change(screen.getByLabelText('artistic.performances'), { target: { value: 'b' } });
      expect(shown()).toBe('b:free');
    });

    it('vote attendu en délibération : la feuille passe au programme du vote', () => {
      const a = two('a', 1, 'finished', 'finished', false);
      const { rerender } = render(show({ ...a, status: 'running' }));
      fireEvent.change(screen.getByLabelText('artistic.program'), {
        target: { value: 'technique' },
      });
      rerender(show({ ...a, status: 'deliberating', awaitedProgram: 'free' }));
      expect(shown()).toBe('a:free');
    });

    it('sans passage conduit : le bulletin clos laisse la place à l’autre programme', () => {
      const done = two('a', 1, 'finished', 'finished', false);
      const ballots = [{ program: 'technique', judgeId: 'j2', closed: true }];
      render(show({ ...done, ballots }));
      expect(shown()).toBe('a:free');
    });

    it('sans passage conduit : le programme choisi reste quand la prestation suivante s’ouvre', () => {
      const { rerender } = render(show(two('a', 1, 'running', 'running', false)));
      expect(shown()).toBe('a:technique');
      fireEvent.change(screen.getByLabelText('artistic.program'), { target: { value: 'free' } });
      rerender(
        show(two('a', 1, 'validated', 'validated', false), two('b', 2, 'running', 'running', false))
      );
      expect(shown()).toBe('b:free');
    });
  });

  it('délibération : la tablette du président y reste, avec le panneau (ADR-0097 § 7)', () => {
    useArtisticState.mockReturnValue(stateOf([perf('a', 1, 'deliberating')]));
    render(<ArtisticJudgeView competition={competition} judgeId="j1" president deliberation />);
    expect(screen.queryByTestId('deliberation')).not.toBeNull();
  });

  it('pas de délibération : juré non président, ou compte du réseau (hors page du jury)', () => {
    useArtisticState.mockReturnValue(stateOf([perf('a', 1, 'running')]));
    const { unmount } = render(
      <ArtisticJudgeView competition={competition} judgeId="j2" president={false} deliberation />
    );
    expect(screen.queryByTestId('deliberation')).toBeNull();
    unmount();
    render(<ArtisticJudgeView competition={competition} judgeId="j1" president />);
    expect(screen.queryByTestId('deliberation')).toBeNull();
  });

  it('président : signalé ; rien à noter : message, aucune feuille', () => {
    useArtisticState.mockReturnValue(stateOf([perf('a', 1, 'planned'), perf('b', 2, 'validated')]));
    render(<ArtisticJudgeView competition={competition} judgeId="j1" president />);
    expect(screen.getByText(/artistic.president/)).toBeInTheDocument();
    expect(screen.getByText('artistic.tablet_no_performance')).toBeInTheDocument();
    expect(screen.queryByTestId('sheet')).toBeNull();
  });

  it('la prestation suivante s’ouvre seule ; un choix du juge n’est plus écrasé', async () => {
    useArtisticState.mockReturnValue(stateOf([perf('a', 1, 'running'), perf('b', 2, 'called')]));
    const { rerender } = render(
      <ArtisticJudgeView competition={competition} judgeId="j1" president={false} />
    );
    useArtisticState.mockReturnValue(stateOf([perf('a', 1, 'validated'), perf('b', 2, 'running')]));
    rerender(<ArtisticJudgeView competition={competition} judgeId="j1" president={false} />);
    await waitFor(() =>
      expect(sheet).toHaveBeenLastCalledWith(
        expect.objectContaining({ performance: expect.objectContaining({ performanceId: 'b' }) })
      )
    );
    fireEvent.change(screen.getByLabelText('artistic.performances'), { target: { value: 'a' } });
    useArtisticState.mockReturnValue(
      stateOf([perf('a', 1, 'validated'), perf('b', 2, 'finished')])
    );
    rerender(<ArtisticJudgeView competition={competition} judgeId="j1" president={false} />);
    expect(sheet).toHaveBeenLastCalledWith(
      expect.objectContaining({ performance: expect.objectContaining({ performanceId: 'a' }) })
    );
  });

  it.each(['synced', 'pending', 'offline', 'error'] as const)(
    'état d’envoi annoncé : %s',
    state => {
      useArtisticSync.mockReturnValue({ run, state });
      useArtisticState.mockReturnValue(stateOf([perf('a', 1, 'running')]));
      render(<ArtisticJudgeView competition={competition} judgeId="j1" president={false} />);
      expect(screen.getByRole('status')).toHaveTextContent(`artistic.tablet_sync_${state}`);
      if (state === 'offline') {
        expect(screen.getByText('artistic.tablet_sync_offline_hint')).toBeInTheDocument();
      }
    }
  );
});

describe('ArtisticGate : place dans le jury', () => {
  beforeEach(() => {
    useIsArtistic.mockReturnValue(true);
    useArtisticState.mockReturnValue(stateOf([perf('a', 1, 'running')]));
  });
  const gate = () =>
    render(
      <ArtisticGate competition={competition}>
        <div>sportif</div>
      </ArtisticGate>
    );

  it('compte lié à un juge : sa feuille seule', async () => {
    useArtisticSeat.mockReturnValue({ kind: 'judge', judgeId: 'j3', president: false });
    gate();
    expect(await screen.findByTestId('sheet')).toHaveTextContent('j3');
    expect(screen.queryByText('poste-complet')).toBeNull();
  });

  it.each([
    ['station', null],
    ['directorate', null],
    ['directorate', 'j1'],
  ])('poste local ou Direction (%s, %s) : écran complet', async (kind, judgeId) => {
    useArtisticSeat.mockReturnValue({ kind, judgeId, president: false });
    gate();
    expect(await screen.findByText('poste-complet')).toBeInTheDocument();
  });

  it('lecture de la place refusée : écran complet, comme avant', async () => {
    useArtisticSeat.mockReturnValue(undefined);
    gate();
    expect(await screen.findByText('poste-complet')).toBeInTheDocument();
  });

  it('compte sans lien : message, ni feuille ni écran complet', () => {
    useArtisticSeat.mockReturnValue({ kind: 'none', judgeId: null, president: false });
    gate();
    expect(screen.getByText('artistic.tablet_unlinked')).toBeInTheDocument();
    expect(screen.queryByText('poste-complet')).toBeNull();
  });

  it('place en cours de lecture : squelette ; épreuve sportive : enfants, place jamais lue', () => {
    useArtisticSeat.mockReturnValue(null);
    gate();
    expect(screen.getByText('skeleton')).toBeInTheDocument();
    useArtisticSeat.mockClear();
    useIsArtistic.mockReturnValue(false);
    gate();
    expect(screen.getByText('sportif')).toBeInTheDocument();
    expect(useArtisticSeat).not.toHaveBeenCalled();
  });
});
