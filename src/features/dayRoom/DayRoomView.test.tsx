// @vitest-environment jsdom
/**
 * Onglet Salle, vue simple (#2706, docs/adr/0067) : une ligne par épreuve, pastille avec texte
 * (rouge « blocage » et ses motifs, grise « sans horaire », terminée), ouverture d'une épreuve.
 * Vue Plan (#1958, docs/adr/0069) : sélecteur, tableau des épreuves, alertes, Gantt par piste,
 * fenêtres des pistes, charge des arbitres par arme.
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
  plan: {
    restMinutes: 10,
    // Pistes et fenêtres servies avec le plan, par la même requête (ADR-0067 §1, ADR-0069 §2)
    stripCount: 3,
    stripWindows: [
      {
        id: 'w1',
        strip: 3,
        start: '2026-12-12T09:00:00.000Z',
        end: '2026-12-12T10:00:00.000Z',
        reason: 'warmup',
      },
    ],
    blocks: [
      {
        id: 'c1:pool:1',
        competitionId: 'c1',
        kind: 'pool',
        index: 1,
        matches: 21,
        strips: [1],
        start: '2026-12-12T09:00:00.000Z',
        end: '2026-12-12T10:45:00.000Z',
        fixed: true,
      },
      {
        id: 'c1:T16',
        competitionId: 'c1',
        kind: 'tableau',
        index: 16,
        matches: 8,
        strips: [1, 2],
        start: '2026-12-12T11:00:00.000Z',
        end: '2026-12-12T12:00:00.000Z',
        fixed: false,
      },
    ],
    events: [
      {
        competitionId: 'c1',
        start: '2026-12-12T09:00:00.000Z',
        poolsEnd: '2026-12-12T10:45:00.000Z',
        tableauStart: '2026-12-12T11:00:00.000Z',
        finalAt: '2026-12-12T14:40:00.000Z',
        end: '2026-12-12T15:10:00.000Z',
      },
    ],
    alerts: [
      {
        type: 'referees_short',
        competitionId: 'c1',
        blockId: 'c1:T16',
        weapon: 'E',
        needed: 2,
        available: 1,
        from: '2026-12-12T11:00:00.000Z',
        to: '2026-12-12T12:00:00.000Z',
      },
      { type: 'no_strip', competitionId: 'c1', blockId: 'c1:pool:4' },
      // Tireur commun, arbitre qui tire (docs/adr/0071)
      {
        type: 'fencer_overlap',
        competitionId: 'c1',
        otherCompetitionId: 'c2',
        blockId: 'c1:pool:2',
        otherBlockId: 'c2:T16',
        name: 'T. Roux',
        certain: true,
        at: '2026-12-12T09:30:00.000Z',
      },
      {
        type: 'fencer_overlap',
        competitionId: 'c1',
        otherCompetitionId: 'c2',
        blockId: 'c1:T16',
        otherBlockId: 'c2:pool:2',
        name: 'A. Morel',
        certain: false,
        at: '2026-12-12T11:00:00.000Z',
      },
      {
        type: 'referee_fencing',
        competitionId: 'c1',
        blockId: 'c1:pool:2',
        name: 'L. Petit',
        certain: true,
        at: '2026-12-12T09:00:00.000Z',
      },
    ],
    refereeLoad: [
      {
        weapon: 'E',
        from: '2026-12-12T09:00:00.000Z',
        to: '2026-12-12T10:45:00.000Z',
        needed: 1,
        available: 1,
      },
      {
        weapon: 'E',
        from: '2026-12-12T11:00:00.000Z',
        to: '2026-12-12T12:00:00.000Z',
        needed: 2,
        available: 1,
      },
    ],
  },
};

const hm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}\\D?${String(d.getMinutes()).padStart(2, '0')}`;
};

describe('DayRoomView', () => {
  let getTimeline: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    getTimeline = vi.fn().mockResolvedValue(timeline);
    (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({
      eventDay: {
        getTimeline,
      },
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

  it('vue Plan (docs/adr/0069) : sélecteur, heures des phases, alertes en toutes lettres', async () => {
    render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    const simple = await screen.findByRole('button', { name: 'dayRoom.view_simple' });
    expect(simple.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'dayRoom.view_plan' }));
    expect(
      screen.getByRole('button', { name: 'dayRoom.view_plan' }).getAttribute('aria-pressed')
    ).toBe('true');
    const row = screen.getByRole('button', { name: 'Épée senior H' }).closest('tr') as HTMLElement;
    const cells = row.querySelectorAll('td');
    const p = timeline.plan.events[0];
    expect(cells[1].textContent).toMatch(new RegExp(`${hm(p.start!)}–${hm(p.poolsEnd!)}`));
    expect(cells[2].textContent).toMatch(new RegExp(`${hm(p.tableauStart!)}–${hm(p.end!)}`));
    expect(cells[3].textContent).toMatch(new RegExp(`≈ ${hm(p.finalAt!)}`));
    // Fin estimée : la même que la vue simple (une seule estimation, ADR-0069 §2)
    expect(cells[4].textContent).toMatch(
      new RegExp(`^${hm(timeline.competitions[0].estimatedEnd!)}$`)
    );
    const alerts = within(screen.getByRole('list', { name: 'dayRoom.plan_alerts' }));
    expect(alerts.getByText(/dayRoom.plan_alert_referees/).textContent).toContain(
      '"block":"dayRoom.plan_tableau {\\"n\\":16}"'
    );
    // Bloc non placé : nom lu dans son identifiant
    expect(alerts.getByText(/dayRoom.plan_alert_no_strip/).textContent).toContain(
      'dayRoom.plan_pool {\\"n\\":4}'
    );
    // Tireur commun (certain ou selon la qualification), arbitre qui tire : nom, épreuve, heure
    const fencer = alerts.getByText(/dayRoom.plan_alert_fencer /).textContent!;
    expect(fencer).toContain('"name":"T. Roux"');
    expect(fencer).toMatch(new RegExp(`"at":"${hm('2026-12-12T09:30:00.000Z')}"`));
    expect(fencer).toContain('"otherBlock":"dayRoom.plan_tableau {\\"n\\":16}"');
    expect(alerts.getByText(/dayRoom.plan_alert_fencer_maybe/).textContent).toContain('A. Morel');
    expect(alerts.getByText(/dayRoom.plan_alert_referee_fencing /).textContent).toContain(
      '"title":"Épée senior H"'
    );
  });

  it('vue Plan : Gantt par piste, blocs commencés distingués, fenêtres grisées, charge des arbitres', async () => {
    // Une seule requête : pistes et fenêtres viennent du plan (ADR-0067 §1, ADR-0069 §1-2)
    const bridge = (window as unknown as { electronAPI: { api: { invoke: Function } } }).electronAPI
      .api;
    const invoke = vi.fn(bridge.invoke);
    bridge.invoke = invoke;
    const { container } = render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'dayRoom.view_plan' }));
    const gantt = screen.getByRole('img', { name: /dayRoom.plan_gantt_label/ });
    // Une ligne par piste de la journée (3), même sans bloc
    expect(
      await within(gantt as unknown as HTMLElement).findByText(/dayRoom.plan_strip \{"n":3\}/)
    ).toBeTruthy();
    // Tour de tableau sur deux pistes : un rectangle par piste ; la poule commencée est figée
    expect(gantt.querySelectorAll('.day-plan-block')).toHaveLength(3);
    expect(gantt.querySelectorAll('.day-plan-block--fixed')).toHaveLength(1);
    // Chaque bloc nomme son épreuve et sa poule n° ou son tableau de N (ADR-0069 §1)
    const titles = [...gantt.querySelectorAll('.day-plan-block title')].map(n => n.textContent);
    expect(titles[0]).toContain('"title":"Épée senior H"');
    expect(titles[0]).toContain('dayRoom.plan_pool {\\"n\\":1}');
    expect(titles[0]).toContain('dayRoom.plan_started');
    expect(titles[1]).toContain('dayRoom.plan_tableau {\\"n\\":16}');
    const shorts = [...gantt.querySelectorAll('.day-plan-block-text')].map(n => n.textContent);
    expect(shorts).toEqual(expect.arrayContaining(['P1', 'T16']));
    expect(gantt.querySelector('.day-plan-window title')?.textContent).toContain(
      'eventDay.reason_warmup'
    );
    expect(gantt.querySelector('.day-plan-now')).not.toBeNull();
    const load = screen.getByRole('img', { name: 'dayRoom.plan_load_label' });
    expect(load.querySelectorAll('.day-plan-load')).toHaveLength(2);
    expect(load.querySelectorAll('.day-plan-load--short')).toHaveLength(1);
    expect(container.textContent).toContain('dayRoom.plan_legend {"rest":10}');
    expect(new Set(invoke.mock.calls.map(c => c[0]))).toEqual(new Set(['getDayTimeline']));
  });

  it('vue Plan : tours commencés sans piste connue sur des lignes « piste inconnue »', async () => {
    const started = (id: string, start: string, end: string) => ({
      id,
      competitionId: 'c1',
      kind: 'tableau' as const,
      index: 8,
      matches: 4,
      strips: [],
      start,
      end,
      fixed: true,
    });
    getTimeline.mockResolvedValue({
      ...timeline,
      plan: {
        ...timeline.plan,
        blocks: [
          ...timeline.plan.blocks,
          // Deux blocs qui se chevauchent : deux lignes ; le troisième reprend la première
          started('c1:T8', '2026-12-12T09:00:00.000Z', '2026-12-12T10:00:00.000Z'),
          started('c2:T8', '2026-12-12T09:30:00.000Z', '2026-12-12T10:30:00.000Z'),
          started('c3:T8', '2026-12-12T10:00:00.000Z', '2026-12-12T10:20:00.000Z'),
        ],
      },
    });
    render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'dayRoom.view_plan' }));
    const gantt = screen.getByRole('img', { name: /dayRoom.plan_gantt_label/ });
    expect(
      await within(gantt as unknown as HTMLElement).findAllByText('dayRoom.plan_strip_unknown')
    ).toHaveLength(2);
    // 3 blocs sur pistes (poule 1 ; tableau de 16 sur 1 et 2) + 3 sans piste
    expect(gantt.querySelectorAll('.day-plan-block')).toHaveLength(6);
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
