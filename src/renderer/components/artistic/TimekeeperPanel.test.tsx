// @vitest-environment jsdom
/**
 * Panneau du chronométreur (EA-10 #2313, docs/adr/0088) : boutons selon la séquence, relevé
 * envoyé sans instant (horloge du moteur), propositions décidées par une commande.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k),
  }),
}));

let timing: unknown = null;
vi.mock('../../hooks/useArtisticState', () => ({
  useArtisticTiming: () => ({ timing, clockOffset: 0 }),
}));

import TimekeeperPanel, { fmtClock, parseClock } from './TimekeeperPanel';

const run = vi.fn(async () => ({}));
const keeper = (o: object = {}) => ({
  timekeeperId: 'T1',
  state: 'idle',
  startedAt: null,
  endedAt: null,
  inOpposition: false,
  manual: false,
  durationMs: null,
  oppositionMs: 0,
  oppositionRatio: null,
  violations: [],
  proposals: [],
  ...o,
});
const base = (timekeepers: object[], extra: object = {}) => ({
  serverNow: 0,
  category: 'duel',
  limits: { minMs: 120000, maxMs: 240000, oppositionRatio: 0.6, minFighters: 2 },
  timekeepers,
  divergence: null,
  provisional: true,
  ...extra,
});
const setup = () =>
  render(
    <TimekeeperPanel
      competitionId="c1"
      performance={{ performanceId: 'p1' } as never}
      run={run as never}
    />
  );
const sent = () => (run.mock.calls[run.mock.calls.length - 1] as unknown as [string, any])[1];

describe('TimekeeperPanel : valeurs déclarées', () => {
  it('affiche la durée et l’opposition déclarées par la chorégraphie importée', () => {
    timing = base([]);
    render(
      <TimekeeperPanel
        competitionId="c1"
        performance={
          {
            performanceId: 'p1',
            declared: { durationMs: 180000, oppositionMs: null, phrases: 4, fighters: 2 },
          } as never
        }
        run={run as never}
      />
    );
    expect(screen.getByText(/artistic\.declared/)).toHaveTextContent('"duration":"3:00"');
    expect(screen.getByText(/artistic\.declared/)).toHaveTextContent('"opposition":"—"');
  });
});

describe('TimekeeperPanel', () => {
  beforeEach(() => run.mockClear());

  it('formate le chrono', () => {
    expect(fmtClock(65_000)).toBe('1:05');
    expect(fmtClock(null)).toBe('—');
  });

  it('rien sans chronométrage', () => {
    timing = null;
    const { container } = setup();
    expect(container).toBeEmptyDOMElement();
  });

  it('avant le début : seul « Début » est actif, le relevé ne porte aucun instant', () => {
    timing = base([]);
    setup();
    expect(screen.getByRole('button', { name: 'artistic.time_end' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'artistic.time_opposition_start' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'artistic.time_start' }));
    expect(run).toHaveBeenCalledWith(
      'markArtisticTime',
      expect.objectContaining({
        performanceId: 'p1',
        timekeeperId: 'T1',
        kind: 'performance_start',
      })
    );
    expect(sent()).not.toHaveProperty('at');
  });

  it('en cours : opposition avec combattants, puis fin', () => {
    timing = base([keeper({ state: 'running', startedAt: 0 })]);
    setup();
    fireEvent.change(screen.getByLabelText('artistic.time_fighters'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'artistic.time_opposition_start' }));
    expect(sent()).toMatchObject({ kind: 'opposition_start', fighters: 3 });
    expect(screen.getByRole('button', { name: 'artistic.time_opposition_stop' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'artistic.time_end' }));
    expect(sent()).toMatchObject({ kind: 'performance_end' });
  });

  it('proposition : décidée par decideArtisticPenalty avec son identifiant', () => {
    timing = base(
      [
        keeper({
          state: 'ended',
          startedAt: 0,
          endedAt: 90000,
          durationMs: 90000,
          violations: [{ kind: 'duration_short', deviationMs: 30000 }],
          proposals: [
            { decisionId: 'time:duration_short:T1', points: 3, violation: 'duration_short' },
          ],
        }),
      ],
      { divergence: { durationMs: 2000, oppositionMs: 0 } }
    );
    setup();
    fireEvent.click(screen.getByRole('button', { name: /artistic\.time_decide/ }));
    expect(run).toHaveBeenCalledWith(
      'decideArtisticPenalty',
      expect.objectContaining({ decisionId: 'time:duration_short:T1', points: 3 })
    );
    expect(screen.getByText(/artistic\.time_divergence/)).toBeInTheDocument();
    expect(screen.getByText('artistic.time_provisional')).toBeInTheDocument();
  });
});

describe('TimekeeperPanel : règlement générique', () => {
  it('écart mesuré : la décision nomme le chronométreur retenu', () => {
    timing = base([
      keeper({
        state: 'ended',
        durationMs: 250000,
        proposals: [
          {
            decisionId: 'time:over_duration',
            points: 1,
            violation: 'duration_long',
            measure: 10000,
          },
        ],
      }),
    ]);
    setup();
    fireEvent.click(screen.getByRole('button', { name: /artistic\.time_decide/ }));
    expect(sent()).toMatchObject({ decisionId: 'time:over_duration', timekeeperId: 'T1' });
  });

  it('règlement sans borne : le chronomètre s’affiche', () => {
    timing = base([], {
      limits: { minMs: null, maxMs: null, oppositionRatio: null, minFighters: 1 },
    });
    setup();
    expect(document.body.textContent).not.toMatch(/NaN|null/);
  });
});

describe('TimekeeperPanel : corrections', () => {
  beforeEach(() => run.mockClear());

  it('lit M:SS, centièmes et secondes ; refuse le reste', () => {
    expect([parseClock('3:00'), parseClock('1:05,45'), parseClock('180')]).toEqual([
      180000, 65450, 180000,
    ]);
    expect([parseClock(''), parseClock('1:75'), parseClock('abc')]).toEqual([null, null, null]);
  });

  it('annule le dernier relevé ; la remise à zéro demande deux clics', () => {
    timing = base([keeper({ state: 'running', startedAt: 0 })]);
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'artistic.time_undo' }));
    expect(sent()).toMatchObject({ timekeeperId: 'T1', scope: 'last' });
    fireEvent.click(screen.getByRole('button', { name: 'artistic.time_reset' }));
    expect(run).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'artistic.time_reset_confirm' }));
    expect(sent()).toMatchObject({ scope: 'all' });
  });

  it('saisit les temps à la main quand les deux champs sont lisibles', () => {
    timing = base([]);
    setup();
    const type = (field: string, value: string) =>
      fireEvent.change(screen.getByLabelText(`artistic.time_manual_${field}`), {
        target: { value },
      });
    const button = screen.getByRole('button', { name: 'artistic.time_manual_set' });
    type('duration', '1:00');
    expect(button).toBeDisabled();
    type('opposition', '0:30');
    fireEvent.click(button);
    expect(sent()).toMatchObject({ durationMs: 60000, oppositionMs: 30000 });
  });
});
