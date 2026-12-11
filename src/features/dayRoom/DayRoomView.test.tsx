// @vitest-environment jsdom
/**
 * Onglet Salle, vue simple (#2706, docs/adr/0067) : une ligne par épreuve, pastille avec texte
 * (rouge « blocage » et ses motifs, grise « sans horaire », terminée), ouverture d'une épreuve.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, renderHook, screen, fireEvent, within } from '@testing-library/react';
import type { DayTimeline } from '../../shared/types/eventDay';
import { stationElectron } from '../../renderer/testUtils/stationBridge';
import { DayRoomView } from './components/DayRoomView';
import { DAY_TIMELINE_REFRESH_MS, useDayTimeline } from './hooks/useDayTimeline';

vi.mock('../../renderer/hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k),
  }),
}));

const NOW = '2026-12-12T10:30:00.000Z';
const timeline: DayTimeline = {
  day: { id: 'd1', name: 'Samedi', date: '2026-12-12' },
  now: NOW,
  blockedAlert: true,
  blockedMinutes: 10,
  competitions: [
    {
      competitionId: 'c1',
      title: 'Épée senior H',
      weapon: 'E',
      gender: 'M',
      category: 'SENIOR',
      phase: { kind: 'pools', round: 1 },
      matchesEntered: 42,
      matchesTotal: 42,
      announcedStart: '09:00',
      estimatedEnd: '2026-12-12T15:10:00.000Z',
      status: 'blocked',
      blocks: [
        { kind: 'phase_settled', since: '2026-12-12T10:12:00.000Z' },
        { kind: 'strip_idle', since: '2026-12-12T10:18:00.000Z', strip: 4 },
      ],
    },
    {
      competitionId: 'c2',
      title: 'Fleuret U17 F',
      weapon: 'F',
      gender: 'F',
      category: 'U17',
      phase: { kind: 'check_in' },
      matchesEntered: null,
      matchesTotal: null,
      announcedStart: null,
      estimatedEnd: null,
      status: 'unscheduled',
      blocks: [],
    },
  ],
};

describe('DayRoomView', () => {
  let getTimeline: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    getTimeline = vi.fn().mockResolvedValue(timeline);
    (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({
      eventDay: { getTimeline },
    });
  });
  afterEach(() => {
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  });

  it('une ligne par épreuve : arme, début annoncé, pastille rouge et ses motifs en texte', async () => {
    render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    const row = (await screen.findByText('Épée senior H')).closest('tr') as HTMLElement;
    expect(getTimeline).toHaveBeenCalledWith('d1');
    expect(row.className).toContain('day-room-row--blocked');
    expect(row.querySelector('.comp-pill-weapon')?.className).toContain('comp-weapon-E');
    expect(within(row).getByText('09:00')).toBeTruthy();
    expect(within(row).getByText('dayRoom.status_blocked')).toBeTruthy();
    expect(within(row).getByText('dayRoom.block_phase_settled {"n":18}')).toBeTruthy();
    expect(within(row).getByText('dayRoom.block_strip_idle {"strip":4,"n":12}')).toBeTruthy();
    expect(screen.getByText('dayRoom.summary_blocked {"n":1}')).toBeTruthy();
  });

  it('phase et avancement, fin estimée, pastille à icône et texte', async () => {
    render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    const row = (await screen.findByText('Épée senior H')).closest('tr') as HTMLElement;
    const cells = row.querySelectorAll('td');
    expect(cells[1].textContent).toContain('competitionList.progress_pools_round {"n":1}');
    expect(cells[1].textContent).toContain('{"entered":42,"total":42}');
    const end = new Date('2026-12-12T15:10:00.000Z');
    const hh = String(end.getHours()).padStart(2, '0');
    const mm = String(end.getMinutes()).padStart(2, '0');
    expect(cells[3].textContent).toMatch(new RegExp(`${hh}\\D?${mm}`));
    expect(cells[3].querySelector('[title="dayRoom.end_hint"]')).not.toBeNull();
    expect(cells[4].querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it('sans horaire : pastille grise, pas de fin estimée ; jamais de vert', async () => {
    render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    const row = (await screen.findByText('Fleuret U17 F')).closest('tr') as HTMLElement;
    expect(within(row).getByText('dayRoom.status_unscheduled')).toBeTruthy();
    expect(within(row).getAllByText('—')).toHaveLength(2);
  });

  it('un clic sur le titre ouvre l’épreuve', async () => {
    const onOpen = vi.fn();
    render(<DayRoomView dayId="d1" onOpenCompetition={onOpen} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Fleuret U17 F' }));
    expect(onOpen).toHaveBeenCalledWith('c2');
  });

  it('journée illisible : message d’erreur annoncé', async () => {
    getTimeline.mockRejectedValue(new Error('x'));
    render(<DayRoomView dayId="nope" onOpenCompetition={() => {}} />);
    expect(await screen.findByText('dayRoom.load_error')).toBeTruthy();
  });

  it('relue toutes les 5 s et au retour sur la fenêtre', async () => {
    vi.useFakeTimers();
    try {
      expect(DAY_TIMELINE_REFRESH_MS).toBe(5000);
      const { result } = renderHook(() => useDayTimeline('d1'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(getTimeline).toHaveBeenCalledTimes(1);
      expect(result.current.timeline).toEqual(timeline);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4999);
      });
      expect(getTimeline).toHaveBeenCalledTimes(1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(getTimeline).toHaveBeenCalledTimes(2);
      await act(async () => {
        window.dispatchEvent(new Event('focus'));
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(getTimeline).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
