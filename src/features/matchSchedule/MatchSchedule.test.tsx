// @vitest-environment jsdom
/**
 * Heure prévue de chaque match (#2473, docs/adr/0070 §3) : une requête par épreuve
 * (getMatchSchedule) relue toutes les 30 s et au retour sur la fenêtre ; « ≈ HH:MM » sur la liste
 * des matchs de poule et les cartes du tableau, rien sans heure prévue.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { Gender, FencerStatus, MatchStatus, type Fencer, type Match } from '../../shared/types';
import { stationElectron } from '../../renderer/testUtils/stationBridge';
import MatchCard from '../../renderer/components/tableau/MatchCard';
import PoolMatchList from '../../renderer/components/pool/PoolMatchList';
import { MATCH_SCHEDULE_REFRESH_MS, MatchScheduleProvider, PlannedTime } from './MatchSchedule';

vi.mock('../../renderer/hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k),
  }),
}));

const AT = '2026-12-12T10:35:00.000Z';

const fencer = (id: string, last: string): Fencer => ({
  id,
  ref: Number(id),
  lastName: last,
  firstName: 'Prénom',
  gender: Gender.MALE,
  nationality: 'FRA',
  status: FencerStatus.CHECKED_IN,
  createdAt: new Date(),
  updatedAt: new Date(),
});

const poolMatch = (id: string, index: number) => ({
  index,
  match: {
    id,
    number: index + 1,
    fencerA: fencer('1', 'Dupont'),
    fencerB: fencer('2', 'Martin'),
    scoreA: null,
    scoreB: null,
    maxScore: 5,
    status: MatchStatus.NOT_STARTED,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as Match,
});

const bout = {
  id: 't1',
  round: 8,
  position: 0,
  fencerA: { id: 'a', lastName: 'Dupont', firstName: 'Jean' },
  fencerB: { id: 'b', lastName: 'Martin', firstName: 'Marie' },
  scoreA: null,
  scoreB: null,
  winner: null,
  isBye: false,
} as never;

describe('MatchScheduleProvider (docs/adr/0070 §3)', () => {
  let getMatchSchedule: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    getMatchSchedule = vi.fn().mockResolvedValue({
      dayId: 'd1',
      now: '2026-12-12T10:00:00.000Z',
      matches: { p2: AT, t1: AT },
    });
    (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({
      eventDay: { getMatchSchedule },
    });
  });
  afterEach(() => {
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  });

  it('liste des matchs de poule : heure prévue sur les matchs qui en ont une, pas sur les autres', async () => {
    render(
      <MatchScheduleProvider competitionId="c1">
        <PoolMatchList
          orderedMatches={
            {
              pending: [poolMatch('p1', 0), poolMatch('p2', 1)],
              finished: [],
              cancelled: [],
            } as never
          }
          isLaserSabre={false}
          isLocked={false}
          openScoreModal={() => {}}
        />
      </MatchScheduleProvider>
    );
    expect(await screen.findAllByText(/^matchSchedule.planned /)).toHaveLength(1);
    expect(getMatchSchedule).toHaveBeenCalledWith('c1');
    // p1 (prochain match) sans heure ; p2 (à venir) avec
    const chip = screen.getByText(/^matchSchedule.planned /).closest('.pml-chip');
    expect(chip).not.toBeNull();
  });

  it('carte du tableau : heure dans le bandeau, badges décalés', async () => {
    const { container } = render(
      <MatchScheduleProvider competitionId="c1">
        <MatchCard match={bout} viewMode="full" baseMatchHeight={100} />
      </MatchScheduleProvider>
    );
    const time = await screen.findByText(/^matchSchedule.planned /);
    expect(time.closest('.match-card-head')).not.toBeNull();
    expect(time.getAttribute('title')).toMatch(/^matchSchedule.planned_hint /);
    expect(container.querySelector('.match-card-slot--planned')).not.toBeNull();
    expect(container.querySelector('.match-card--badges')).not.toBeNull();
  });

  it('sans fournisseur ou sans heure : rien', () => {
    const { container } = render(<PlannedTime matchId="t1" />);
    expect(container.textContent).toBe('');
  });

  it('relue toutes les 30 s et au retour sur la fenêtre', async () => {
    vi.useFakeTimers();
    try {
      expect(MATCH_SCHEDULE_REFRESH_MS).toBe(30_000);
      render(
        <MatchScheduleProvider competitionId="c1">
          <PlannedTime matchId="t1" />
        </MatchScheduleProvider>
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(getMatchSchedule).toHaveBeenCalledTimes(1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(getMatchSchedule).toHaveBeenCalledTimes(2);
      await act(async () => {
        window.dispatchEvent(new Event('focus'));
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(getMatchSchedule).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
