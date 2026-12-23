// @vitest-environment jsdom
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Competition, Fencer, Pool, PoolRanking } from '../../../shared/types';
import { OrgNote } from '../../../shared/types/remote';
import { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { frT } from '../../testUtils/i18nMock';
import { KioskMenu } from './KioskMenu';
import { KioskPoolsView } from './KioskPoolsView';
import { KioskRankingView } from './KioskRankingView';
import { KioskTableauView } from './KioskTableauView';
import { KioskMatchCard } from './KioskMatchCard';
import { KioskPodium } from './KioskPodium';
import { KioskElimRanking } from './KioskElimRanking';
import { KioskOrgNoteOverlay } from './KioskOrgNoteOverlay';

vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));

const fencer = (id: string, lastName: string) =>
  ({ id, lastName, firstName: 'Alex', club: 'CE' }) as Fencer;
const a = fencer('a', 'DURAND');
const b = fencer('b', 'MARTIN');
const competition = { id: 'c1', title: 'Open' } as Competition;
const match = {
  id: 'm1',
  round: 2,
  fencerA: a,
  fencerB: b,
  winner: a,
  scoreA: 15,
  scoreB: 9,
  isBye: false,
} as TableauMatch;
const ranking = [
  {
    fencer: a,
    rank: 1,
    ratio: 1,
    index: 6,
    touchesScored: 15,
    touchesReceived: 9,
    victories: 1,
    defeats: 0,
    matchesPlayed: 1,
  },
] as PoolRanking[];

describe('kioskDisplay (#2200)', () => {
  it('KioskMenu : change de vue, vue sans données désactivée', () => {
    const onViewChange = vi.fn();
    const onClose = vi.fn();
    render(
      <KioskMenu
        visible
        currentView="pools"
        hasPoolData
        hasRankingData
        hasTableauData={false}
        onViewChange={onViewChange}
        onClose={onClose}
      />
    );
    fireEvent.click(screen.getByText(frT('kiosk.ranking')));
    expect(onViewChange).toHaveBeenCalledWith('ranking');
    expect(screen.getByRole('button', { name: new RegExp(frT('kiosk.tableau')) })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(frT('kiosk.close')) }));
    expect(onClose).toHaveBeenCalled();
  });

  it('KioskPoolsView : classement de la poule, points de navigation', () => {
    const pool = { id: 'p1', number: 1, matches: [], ranking } as unknown as Pool;
    const onSelectPool = vi.fn();
    const { container } = render(
      <KioskPoolsView
        competition={competition}
        pools={[pool, { ...pool, id: 'p2', number: 2 }]}
        currentPool={pool}
        currentPoolIndex={0}
        onSelectPool={onSelectPool}
        poolCompleted={0}
        poolTotal={0}
        poolProgress={0}
      />
    );
    expect(screen.getByText('DURAND Alex')).toBeInTheDocument();
    expect(screen.getByText(frT('kiosk.no_live'))).toBeInTheDocument();
    const dots = container.firstElementChild!.lastElementChild!.children;
    fireEvent.click(dots[1]);
    expect(onSelectPool).toHaveBeenCalledWith(1);
  });

  it('KioskRankingView : ligne du classement, ref de défilement', () => {
    const ref = React.createRef<HTMLDivElement>();
    render(
      <KioskRankingView
        competition={competition}
        overallRanking={ranking}
        isLaserSabre={false}
        scrollRef={ref}
      />
    );
    expect(screen.getByText('DURAND')).toBeInTheDocument();
    expect(ref.current).toHaveAttribute('data-kiosk-scroll');
  });

  it('KioskMatchCard : scores d’un match fini, exempt', () => {
    const { rerender } = render(<KioskMatchCard match={match} />);
    expect(screen.getByText('15')).toBeInTheDocument();
    expect(screen.getByText('9')).toBeInTheDocument();
    rerender(<KioskMatchCard match={{ ...match, isBye: true }} />);
    expect(screen.getByText(frT('kiosk.bye'))).toBeInTheDocument();
  });

  it('KioskPodium : noms des trois places', () => {
    render(<KioskPodium podium={{ first: a, second: b, third: null }} />);
    expect(screen.getByText('DURAND Alex')).toBeInTheDocument();
    expect(screen.getByText('MARTIN Alex')).toBeInTheDocument();
    expect(screen.getByText('–')).toBeInTheDocument();
  });

  it('KioskElimRanking : tour d’élimination affiché', () => {
    render(
      <KioskElimRanking
        elimRanking={[{ place: 5, fencer: b, eliminatedAt: 'Quarts' }]}
        scrollRef={React.createRef<HTMLDivElement>()}
      />
    );
    expect(screen.getByText('Quarts')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('KioskTableauView : tour en cours, puis tableau terminé', () => {
    const props = {
      competition,
      activeRoundMatches: [match],
      podium: null,
      elimRanking: [],
      scrollRef: React.createRef<HTMLDivElement>(),
    };
    const { rerender } = render(<KioskTableauView {...props} activeRound={2} />);
    expect(screen.getByText(frT('tableau.round_final'))).toBeInTheDocument();
    expect(screen.getByText('15')).toBeInTheDocument();
    rerender(<KioskTableauView {...props} activeRound={null} />);
    expect(screen.getByText(frT('kiosk.final_results'))).toBeInTheDocument();
  });

  it('KioskOrgNoteOverlay : message de la note', () => {
    render(<KioskOrgNoteOverlay orgNote={{ message: 'Repas' } as OrgNote} countdown="" />);
    expect(screen.getByText(/Repas/)).toBeInTheDocument();
  });
});
