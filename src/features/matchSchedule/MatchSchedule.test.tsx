// @vitest-environment jsdom
/**
 * Heure prévue de chaque match (#2473, docs/adr/0070 §3) : une requête par épreuve
 * (getMatchSchedule) relue toutes les 30 s et au retour sur la fenêtre ; « ≈ HH:MM » sur la liste
 * des matchs de poule et les cartes du tableau, rien sans heure prévue.
 */
import React from 'react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { Gender, FencerStatus, MatchStatus, type Fencer, type Match } from '../../shared/types';
import { stationElectron } from '../../renderer/testUtils/stationBridge';
import MatchCard from '../../renderer/components/tableau/MatchCard';
import PoolMatchList from '../../renderer/components/pool/PoolMatchList';
import { setActiveLanguage } from '../../shared/utils/localeFormat';
import {
  MATCH_SCHEDULE_REFRESH_MS,
  MatchScheduleProvider,
  PlannedTime,
  plannedClock,
} from './MatchSchedule';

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

const poolMatch = (id: string, index: number, status = MatchStatus.NOT_STARTED) => ({
  index,
  match: {
    id,
    number: index + 1,
    fencerA: fencer('1', 'Dupont'),
    fencerB: fencer('2', 'Martin'),
    scoreA: null,
    scoreB: null,
    maxScore: 5,
    status,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as Match,
});

const poolList = (pending: ReturnType<typeof poolMatch>[]) => (
  <MatchScheduleProvider competitionId="c1">
    <PoolMatchList
      orderedMatches={{ pending, finished: [], cancelled: [] } as never}
      isLaserSabre={false}
      isLocked={false}
      openScoreModal={() => {}}
    />
  </MatchScheduleProvider>
);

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
      matches: { p1: AT, p2: AT, t1: AT },
    });
    (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({
      eventDay: { getMatchSchedule },
    });
  });
  afterEach(() => {
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  });

  it('liste des matchs de poule : heure prévue sur le prochain match et les matchs à venir', async () => {
    render(poolList([poolMatch('p1', 0), poolMatch('p2', 1)]));
    const times = await screen.findAllByText(/^matchSchedule.planned /);
    expect(getMatchSchedule).toHaveBeenCalledWith('c1');
    expect(times).toHaveLength(2);
    expect(times[0].closest('.pml-next-head')).not.toBeNull();
    expect(times[1].closest('.pml-chip')).not.toBeNull();
  });

  it('liste des matchs de poule : rien sur un match en cours, même avec une heure relue', async () => {
    render(poolList([poolMatch('p1', 0, MatchStatus.IN_PROGRESS), poolMatch('p2', 1)]));
    const times = await screen.findAllByText(/^matchSchedule.planned /);
    expect(times).toHaveLength(1);
    expect(times[0].closest('.pml-chip')).not.toBeNull();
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

  it.each([
    ['joué', { scoreA: 15, scoreB: 9, winner: { id: 'a', lastName: 'Dupont', firstName: 'Jean' } }],
    ['commencé', { scoreA: 3, scoreB: null }],
  ])('carte du tableau : rien sur un match %s, même avec une heure relue', async (_l, patch) => {
    const { container } = render(
      <MatchScheduleProvider competitionId="c1">
        <MatchCard
          match={{ ...(bout as object), ...patch } as never}
          viewMode="full"
          baseMatchHeight={100}
        />
      </MatchScheduleProvider>
    );
    await act(async () => {});
    expect(getMatchSchedule).toHaveBeenCalled();
    expect(container.querySelector('.planned-time')).toBeNull();
    expect(container.querySelector('.match-card-slot--planned')).toBeNull();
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

describe('format « ≈ HH:MM » (docs/adr/0070 §3)', () => {
  const locales = join(__dirname, '../../renderer/locales');
  const languages = readdirSync(locales)
    .filter(f => f.endsWith('.json'))
    .map(f => f.replace(/\.json$/, ''));

  afterEach(() => setActiveLanguage('fr'));

  it('chaque langue affiche « ≈ {{time}} »', () => {
    expect(languages).toHaveLength(10);
    for (const lang of languages) {
      const json = JSON.parse(readFileSync(join(locales, `${lang}.json`), 'utf8'));
      expect(json.matchSchedule.planned, lang).toBe('≈ {{time}}');
    }
  });

  it('heure sur 24 h, HH:MM, dans chaque langue (zh-HK compris)', () => {
    for (const lang of languages) {
      setActiveLanguage(lang);
      expect(plannedClock('2026-12-12T22:05:00.000Z'), lang).toMatch(/^\d{2}:\d{2}$/);
      expect(plannedClock('2026-12-12T09:05:00.000Z'), lang).toMatch(/^\d{2}:05$/);
    }
  });
});

describe('écran du DT seul (docs/adr/0070 §3)', () => {
  /** Fichiers d'un dossier, récursivement */
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap(e =>
      e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]
    );

  it('ni impression (PDF) ni réseau (pages distantes, serveur distant) ne lisent l’heure prévue', () => {
    const src = join(__dirname, '../..');
    const watched = [
      ...files(join(src, 'shared/utils/pdfExport')),
      ...['pdfExport.ts', 'pdfPreviewData.ts', 'fencerDetailPdfExport.ts'].map(f =>
        join(src, 'shared/utils', f)
      ),
      ...files(join(src, 'remote')),
      ...files(join(src, 'main/remote')),
    ].filter(f => /\.(ts|tsx|js|html)$/.test(f) && !/\.test\./.test(f));
    expect(watched.length).toBeGreaterThan(20);
    for (const f of watched)
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/getMatchSchedule|matchSchedule|plannedAt/i);
  });
});
