// @vitest-environment jsdom
/**
 * Onglet Salle, vue simple (#2706, docs/adr/0067) : une ligne par épreuve, pastille avec texte
 * (rouge « blocage » et ses motifs, grise « sans horaire », terminée), ouverture d'une épreuve.
 * Vue Plan (#1958, docs/adr/0069) : sélecteur, tableau des épreuves, alertes, Gantt par piste,
 * fenêtres des pistes, charge des arbitres par arme.
 */
import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  act,
  render,
  renderHook,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import type { DayTimeline } from '../../shared/types/eventDay';
import { ApiError } from '../../shared/api/client';
import { ConfirmProvider } from '../../renderer/components/ConfirmDialog';
import { stationElectron } from '../../renderer/testUtils/stationBridge';
import { DayRoomView } from './components/DayRoomView';
import { isoAtLocalTime, moveStrips } from './planMove';
import { DAY_TIMELINE_REFRESH_MS, useDayTimeline } from './hooks/useDayTimeline';

vi.mock('../../renderer/hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k),
  }),
}));

const NOW = '2026-12-12T10:30:00.000Z';
/** Bloc sans plan publié (docs/adr/0079) */
const UNPUBLISHED = {
  pinned: false,
  announcedStart: null,
  announcedEnd: null,
  lateMinutes: null,
} as const;
const timeline: DayTimeline = {
  day: { id: 'd1', name: 'Samedi', date: '2026-12-12' },
  now: NOW,
  blockedAlert: true,
  blockedMinutes: 10,
  publishedVersion: null,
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
      announcedEnd: null,
      lateMinutes: null,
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
      announcedEnd: null,
      lateMinutes: null,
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
        ...UNPUBLISHED,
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
        ...UNPUBLISHED,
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
  resources: { referees: [], strips: [] },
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

  it('sélecteur : la vue « Ressources » affiche arbitres et pistes', async () => {
    render(<DayRoomView dayId="d1" onOpenCompetition={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'dayRoom.view_resources' }));
    expect(screen.getByText('dayRoom.res_no_strip')).toBeTruthy();
    expect(screen.getByText('dayRoom.res_no_referee')).toBeTruthy();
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
    // Heures estimées : « ≈ HH:MM » (ADR-0079 §7)
    expect(cells[1].textContent).toMatch(new RegExp(`^≈ ${hm(p.start!)}–${hm(p.poolsEnd!)}`));
    expect(cells[2].textContent).toMatch(new RegExp(`^≈ ${hm(p.tableauStart!)}–${hm(p.end!)}`));
    expect(cells[3].textContent).toMatch(new RegExp(`≈ ${hm(p.finalAt!)}`));
    // Fin estimée : la même que la vue simple (une seule estimation, ADR-0069 §2)
    expect(cells[4].textContent).toMatch(
      new RegExp(`^≈ ${hm(timeline.competitions[0].estimatedEnd!)}$`)
    );
    const alerts = within(screen.getByRole('list', { name: 'dayRoom.plan_alerts' }));
    const referees = alerts.getByText(/dayRoom.plan_alert_referees/).textContent!;
    expect(referees).toContain('"block":"dayRoom.plan_tableau {\\"n\\":16}"');
    // Créneau du brouillon : estimé « ≈ HH:MM–HH:MM » (ADR-0079 §7, ADR-0069 §1)
    expect(referees).toMatch(new RegExp(`"from":"≈ ${hm('2026-12-12T11:00:00.000Z')}"`));
    expect(referees).toMatch(new RegExp(`"to":"${hm('2026-12-12T12:00:00.000Z')}"`));
    // Bloc non placé : nom lu dans son identifiant
    expect(alerts.getByText(/dayRoom.plan_alert_no_strip/).textContent).toContain(
      'dayRoom.plan_pool {\\"n\\":4}'
    );
    // Tireur commun (certain ou selon la qualification), arbitre qui tire : nom, épreuve, heure
    const fencer = alerts.getByText(/dayRoom.plan_alert_fencer /).textContent!;
    expect(fencer).toContain('"name":"T. Roux"');
    // Heures du brouillon : estimées « ≈ HH:MM » (ADR-0079 §7)
    expect(fencer).toMatch(new RegExp(`"at":"≈ ${hm('2026-12-12T09:30:00.000Z')}"`));
    expect(fencer).toContain('"otherBlock":"dayRoom.plan_tableau {\\"n\\":16}"');
    const maybe = alerts.getByText(/dayRoom.plan_alert_fencer_maybe/).textContent!;
    expect(maybe).toContain('A. Morel');
    expect(maybe).toMatch(new RegExp(`"at":"≈ ${hm('2026-12-12T11:00:00.000Z')}"`));
    const refereeFencing = alerts.getByText(/dayRoom.plan_alert_referee_fencing /).textContent!;
    expect(refereeFencing).toContain('"title":"Épée senior H"');
    expect(refereeFencing).toMatch(new RegExp(`"at":"≈ ${hm('2026-12-12T09:00:00.000Z')}"`));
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
    // Info-bulle d'un bloc : début estimé « ≈ HH:MM » (ADR-0079 §7)
    expect(gantt.querySelector('.day-plan-block title')?.textContent).toContain('"from":"≈ ');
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
    // Le plan vient de getDayTimeline seule ; le seuil du bandeau « Publier » est un réglage du poste
    expect(new Set(invoke.mock.calls.map(c => c[0]))).toEqual(
      new Set(['getDayTimeline', 'getStationSettings'])
    );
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
      ...UNPUBLISHED,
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

  /** Journée avec un plan publié (version 2) : une épreuve en retard, une à l'heure */
  const published = (blockPatch: Record<string, unknown> = {}): DayTimeline => ({
    ...timeline,
    publishedVersion: 2,
    competitions: [
      {
        ...timeline.competitions[0],
        status: 'late',
        estimatedEnd: '2026-12-12T15:10:00.000Z',
        announcedEnd: '2026-12-12T14:40:00.000Z',
        lateMinutes: 30,
        blocks: [],
      },
      {
        ...timeline.competitions[1],
        status: 'on_time',
        estimatedEnd: '2026-12-12T16:05:00.000Z',
        announcedEnd: '2026-12-12T16:00:00.000Z',
        lateMinutes: 5,
      },
    ],
    plan: {
      ...timeline.plan,
      blocks: timeline.plan.blocks.map(b =>
        b.fixed
          ? b
          : {
              ...b,
              announcedStart: '2026-12-12T11:00:00.000Z',
              announcedEnd: '2026-12-12T12:00:00.000Z',
              lateMinutes: 20,
              ...blockPatch,
            }
      ),
    },
  });

  it('plan publié : pastilles orange « en retard » et bleue « à l’heure », ≈ fin estimée et fin annoncée', async () => {
    getTimeline.mockResolvedValue(published());
    render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    const late = (await screen.findByText('Épée senior H')).closest('tr') as HTMLElement;
    const onTime = screen.getByText('Fleuret U17 F').closest('tr') as HTMLElement;
    expect(late.className).toContain('day-room-row--late');
    expect(within(late).getByText('Épée senior H')).toBeTruthy();
    const lateBadge = within(late).getByText('dayRoom.status_late {"n":30}');
    expect(lateBadge.className).toContain('day-room-status--late');
    expect(lateBadge.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    const onTimeBadge = within(onTime).getByText('dayRoom.status_on_time');
    expect(onTimeBadge.className).toContain('day-room-status--on-time');
    expect(onTimeBadge.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    // Fin estimée précédée de « ≈ », fin annoncée sans signe, à la minute
    const end = late.querySelectorAll('td')[3];
    expect(end.textContent).toMatch(new RegExp(`≈ ${hm('2026-12-12T15:10:00.000Z')}`));
    expect(end.textContent).toMatch(
      new RegExp(`dayRoom.end_announced \\{"time":"${hm('2026-12-12T14:40:00.000Z')}"\\}`)
    );
    // Résumé en tête : une épreuve en retard (rien de vert)
    expect(screen.getByText('dayRoom.summary_late {"n":1}')).toBeTruthy();
  });

  it('couleurs des pastilles : orange pour le retard, bleu « à l’heure », jamais de vert (ADR-0079 §7, ADR-0067 §4)', () => {
    const css = readFileSync(join(__dirname, '../../renderer/styles/day-room.css'), 'utf8');
    const colorOf = (cls: string) =>
      new RegExp(`\\.${cls}\\s*\\{[^}]*color:\\s*(#[0-9a-f]{6})`, 'i').exec(css)?.[1];
    const hue = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
      const max = Math.max(r, g, b);
      const d = max - Math.min(r, g, b);
      if (d === 0) return 0;
      const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (h * 60 + 360) % 360;
    };
    const onTime = colorOf('day-room-status--on-time')!;
    const late = colorOf('day-room-status--late')!;
    // Bleu : teinte 200°–260° ; orange : 20°–45° ; aucun vert (90°–160°)
    expect(hue(onTime)).toBeGreaterThanOrEqual(200);
    expect(hue(onTime)).toBeLessThanOrEqual(260);
    expect(hue(late)).toBeGreaterThanOrEqual(20);
    expect(hue(late)).toBeLessThanOrEqual(45);
    for (const m of css.matchAll(/\.day-room-status--[\w-]+\s*\{[^}]*color:\s*(#[0-9a-f]{6})/gi)) {
      const h = hue(m[1]);
      expect(h >= 90 && h <= 160, m[0]).toBe(false);
    }
  });

  it('plan publié : bandeau « Publier » quand un bloc à venir s’écarte du seuil, pas en dessous', async () => {
    const settings = { get: vi.fn().mockResolvedValue({ dayLateMinutes: 15 }) };
    (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({
      eventDay: { getTimeline },
      settings,
    });
    getTimeline.mockResolvedValue(published({ lateMinutes: 20 }));
    const { unmount } = render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'dayRoom.view_plan' }));
    expect(await screen.findByText('dayRoom.plan_suggest_publish')).toBeTruthy();
    expect(screen.getByText('dayRoom.plan_published_version {"n":2}')).toBeTruthy();
    unmount();
    getTimeline.mockResolvedValue(published({ lateMinutes: 5 }));
    render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'dayRoom.view_plan' }));
    await screen.findByText('dayRoom.plan_published_version {"n":2}');
    expect(screen.queryByText('dayRoom.plan_suggest_publish')).toBeNull();
  });

  it('plan publié : bloc absent de la version « non publié » ; retard du tour de poules, le plus grand de ses blocs', async () => {
    const tl = published({ lateMinutes: 20 });
    const pool = tl.plan.blocks[0];
    tl.plan.blocks = [
      { ...pool, announcedStart: pool.start, announcedEnd: pool.end, lateMinutes: 12 },
      {
        ...pool,
        id: 'c1:pool:2',
        index: 2,
        fixed: false,
        strips: [2],
        announcedStart: pool.start,
        announcedEnd: pool.end,
        lateMinutes: 25,
      },
      ...tl.plan.blocks.slice(1),
    ];
    getTimeline.mockResolvedValue(tl);
    const { unmount } = render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'dayRoom.view_plan' }));
    const phases = screen.getByRole('table', { name: /dayRoom.plan_caption/ });
    expect(within(phases).getByText('dayRoom.plan_block_late {"n":25}')).toBeTruthy();
    expect(screen.queryByText('dayRoom.plan_block_unpublished')).toBeNull();
    unmount();
    getTimeline.mockResolvedValue(
      published({ announcedStart: null, announcedEnd: null, lateMinutes: null })
    );
    render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'dayRoom.view_plan' }));
    expect((await screen.findAllByText('dayRoom.plan_block_unpublished')).length).toBeGreaterThan(
      0
    );
  });

  it('plan non publié : « Plan non publié » et publication de la version 1', async () => {
    const publishPlan = vi.fn().mockResolvedValue({ version: 1, publishedAt: NOW, moves: [] });
    (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({
      eventDay: { getTimeline, publishPlan },
    });
    render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'dayRoom.view_plan' }));
    expect(screen.getByText('dayRoom.plan_unpublished')).toBeTruthy();
    expect(screen.queryByText('dayRoom.plan_suggest_publish')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'dayRoom.plan_publish' }));
    await waitFor(() => expect(publishPlan).toHaveBeenCalledWith('d1', 0, false));
    expect(await screen.findByText('dayRoom.plan_published_done {"n":1}')).toBeTruthy();
    // La journée est relue après la publication
    await waitFor(() => expect(getTimeline.mock.calls.length).toBeGreaterThan(1));
  });

  it('publier : convocations déplacées listées (avancées en tête), confirmation, relance avec confirmMoves', async () => {
    const moves = [
      {
        blockId: 'c1:T16',
        competitionId: 'c1',
        kind: 'tableau',
        index: 16,
        before: { start: '2026-12-12T11:30:00.000Z', strips: [1, 2] },
        after: { start: '2026-12-12T11:00:00.000Z', strips: [1, 2] },
        advanced: true,
      },
      {
        blockId: 'c1:pool:2',
        competitionId: 'c1',
        kind: 'pool',
        index: 2,
        before: { start: '2026-12-12T09:00:00.000Z', strips: [3] },
        after: { start: '2026-12-12T09:30:00.000Z', strips: [1] },
        advanced: false,
      },
    ];
    const publishPlan = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError('day_plan_moves_unconfirmed', 'Convocations déplacées', { moves })
      )
      .mockResolvedValueOnce({ version: 3, publishedAt: NOW, moves });
    getTimeline.mockResolvedValue(published());
    (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({
      eventDay: { getTimeline, publishPlan },
    });
    render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'dayRoom.view_plan' }));
    fireEvent.click(screen.getByRole('button', { name: 'dayRoom.plan_publish' }));
    const dialog = await screen.findByRole('dialog');
    expect(publishPlan).toHaveBeenLastCalledWith('d1', 2, false);
    const items = within(dialog).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain('dayRoom.plan_move_advanced');
    expect(items[1].textContent).toContain('dayRoom.plan_move_changed');
    fireEvent.click(within(dialog).getByRole('button', { name: 'dayRoom.plan_moves_confirm' }));
    await waitFor(() => expect(publishPlan).toHaveBeenLastCalledWith('d1', 2, true));
    expect(await screen.findByText('dayRoom.plan_published_done {"n":3}')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('publier : plan publié entre-temps (day_plan_stale), message et relecture', async () => {
    const publishPlan = vi
      .fn()
      .mockRejectedValue(new ApiError('day_plan_stale', 'Plan publié entre-temps', { version: 3 }));
    (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({
      eventDay: { getTimeline, publishPlan },
    });
    render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'dayRoom.view_plan' }));
    const before = getTimeline.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'dayRoom.plan_publish' }));
    expect((await screen.findByRole('alert')).textContent).toBe('dayRoom.plan_stale');
    await waitFor(() => expect(getTimeline.mock.calls.length).toBeGreaterThan(before));
  });

  it('déplacer par le formulaire (piste + heure) : pistes consécutives, décalage affiché avec sa cause', async () => {
    const pinPlanBlock = vi.fn().mockResolvedValue({
      pin: { blockId: 'c1:T16', strips: [2, 3], start: '' },
      placed: null,
      shifted: {
        requested: '2026-12-12T12:30:00.000Z',
        start: '2026-12-12T12:45:00.000Z',
        cause: 'strip_busy',
      },
    });
    (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({
      eventDay: { getTimeline, pinPlanBlock },
    });
    render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'dayRoom.view_plan' }));
    // Un bloc commencé ne se déplace pas : seul le tour de tableau à venir a son bouton
    expect(screen.getAllByRole('button', { name: /dayRoom.plan_move_block/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /dayRoom.plan_move_block/ }));
    const form = screen.getByRole('group', { name: /dayRoom.plan_move_title/ });
    fireEvent.change(within(form).getByRole('spinbutton'), { target: { value: '2' } });
    const [hours, minutes] = within(form).getAllByRole('combobox');
    fireEvent.change(hours, { target: { value: '12' } });
    fireEvent.change(minutes, { target: { value: '30' } });
    fireEvent.click(within(form).getByRole('button', { name: 'dayRoom.plan_move' }));
    const start = isoAtLocalTime('2026-12-12T11:00:00.000Z', '12:30');
    await waitFor(() => expect(pinPlanBlock).toHaveBeenCalledWith('d1', 'c1:T16', [2, 3], start));
    const status = await screen.findByText(/dayRoom.plan_alert_pin_strip_busy/);
    expect(status.textContent).toContain('"block":"dayRoom.plan_tableau {\\"n\\":16}"');
    // Heure obtenue (brouillon) : « ≈ HH:MM » ; heure demandée sans signe (ADR-0079 §7)
    expect(status.textContent).toContain('"start":"≈ ');
    expect(status.textContent).not.toContain('"requested":"≈');
  });

  it('heures à la minute, sans arrondi : 15 h 10 min 50 s s’affiche 15:10 (ADR-0079 §7)', async () => {
    const tl = published();
    tl.competitions[0] = { ...tl.competitions[0], estimatedEnd: '2026-12-12T15:10:50.000Z' };
    getTimeline.mockResolvedValue(tl);
    render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    const row = (await screen.findByText('Épée senior H')).closest('tr') as HTMLElement;
    const end = row.querySelectorAll('td')[3].textContent ?? '';
    expect(end).toMatch(new RegExp(`≈ ${hm('2026-12-12T15:10:00.000Z')}`));
    expect(end).not.toMatch(new RegExp(hm('2026-12-12T15:11:00.000Z')));
  });

  it('bloc déjà annoncé : confirmation dans l’application avant le déplacement ; refus : rien n’est envoyé', async () => {
    const pinPlanBlock = vi.fn().mockResolvedValue({ pin: {}, placed: null, shifted: null });
    getTimeline.mockResolvedValue(published());
    (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({
      eventDay: { getTimeline, pinPlanBlock },
    });
    render(
      <ConfirmProvider>
        <DayRoomView dayId="d1" onOpenCompetition={() => {}} />
      </ConfirmProvider>
    );
    fireEvent.click(await screen.findByRole('button', { name: 'dayRoom.view_plan' }));
    fireEvent.click(screen.getByRole('button', { name: /dayRoom.plan_move_block/ }));
    fireEvent.click(
      within(screen.getByRole('group', { name: /dayRoom.plan_move_title/ })).getByRole('button', {
        name: 'dayRoom.plan_move',
      })
    );
    let dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('dayRoom.plan_move_confirm');
    expect(pinPlanBlock).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(pinPlanBlock).not.toHaveBeenCalled();
    fireEvent.click(
      within(screen.getByRole('group', { name: /dayRoom.plan_move_title/ })).getByRole('button', {
        name: 'dayRoom.plan_move',
      })
    );
    dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'dayRoom.plan_move' }));
    await waitFor(() => expect(pinPlanBlock).toHaveBeenCalledTimes(1));
  });

  it('bloc déplacé : épingle (icône et texte), position annoncée, « Libérer » rend le bloc au planificateur', async () => {
    const unpinPlanBlock = vi.fn().mockResolvedValue(true);
    getTimeline.mockResolvedValue(
      published({ pinned: true, announcedStart: '2026-12-12T10:30:00.000Z' })
    );
    (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({
      eventDay: { getTimeline, unpinPlanBlock },
    });
    render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'dayRoom.view_plan' }));
    const gantt = screen.getByRole('img', { name: /dayRoom.plan_gantt_label/ });
    expect(gantt.querySelectorAll('.day-plan-pin')).toHaveLength(2);
    expect(gantt.querySelectorAll('.day-plan-block--pinned')).toHaveLength(2);
    // Contour de la position annoncée, quand elle diffère du bloc
    expect(gantt.querySelectorAll('.day-plan-announced')).toHaveLength(2);
    expect(screen.getAllByText('dayRoom.plan_pinned').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /dayRoom.plan_release_block/ }));
    await waitFor(() => expect(unpinPlanBlock).toHaveBeenCalledWith('d1', 'c1:T16'));
  });

  it('glisser-déposer d’un bloc à venir vers une autre piste et heure (pointeur)', async () => {
    const pinPlanBlock = vi.fn().mockResolvedValue({ pin: {}, placed: null, shifted: null });
    (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({
      eventDay: { getTimeline, pinPlanBlock },
    });
    render(<DayRoomView dayId="d1" onOpenCompetition={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'dayRoom.view_plan' }));
    const gantt = screen.getByRole('img', { name: /dayRoom.plan_gantt_label/ });
    const movable = gantt.querySelectorAll('.day-plan-block--movable');
    expect(movable).toHaveLength(2);
    // Bloc commencé : pas de déplacement
    expect(gantt.querySelectorAll('.day-plan-block--fixed.day-plan-block--movable')).toHaveLength(
      0
    );
    // Premier rectangle du tour (piste 1, y ≈ 22 + 3) : un pas de piste vers le bas, sans glissement horizontal
    fireEvent.pointerDown(movable[0], { clientX: 500, clientY: 22 + 13, button: 0, pointerId: 1 });
    fireEvent.pointerMove(gantt, { clientX: 500, clientY: 22 + 26 + 13, pointerId: 1 });
    fireEvent.pointerUp(gantt, { clientX: 500, clientY: 22 + 26 + 13, pointerId: 1 });
    await waitFor(() => expect(pinPlanBlock).toHaveBeenCalled());
    const [dayId, blockId, strips, start] = pinPlanBlock.mock.calls[0];
    expect([dayId, blockId, strips]).toEqual(['d1', 'c1:T16', [2, 3]]);
    expect(start).toBe('2026-12-12T11:00:00.000Z');
  });

  it('moveStrips : pistes consécutives bornées à la salle', () => {
    expect(moveStrips(2, 0, 2, 3)).toEqual([2, 3]);
    expect(moveStrips(2, 0, 3, 3)).toEqual([2, 3]);
    expect(moveStrips(2, 1, 1, 3)).toEqual([1, 2]);
    expect(moveStrips(1, 0, 9, 4)).toEqual([4]);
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
