/**
 * Pause commune des arbitres d'une journée (#2712, docs/adr/0068) : une fenêtre `break` par
 * arbitre coché, sans doublon ; retrait groupé.
 */
// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { DayRefereeBreaksPanel } from '../DayUnavailabilityPanel';
import type { DayUnavailability } from '../../../shared/types/eventDay';

const api = vi.hoisted(() => ({ addUnavailability: vi.fn(), removeUnavailability: vi.fn() }));
vi.mock('../../api/stationApi', () => ({ useStationApi: () => ({ eventDay: api }) }));
vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));

const referees = [
  { id: 'a', name: 'Alice' },
  { id: 'b', name: 'Bob' },
];
const at = (h: number) => new Date(2026, 11, 12, h).toISOString();
const win = (id: string, dayRefereeId: string): DayUnavailability => ({
  id,
  eventDayId: 'd1',
  resource: 'referee',
  dayRefereeId,
  strip: null,
  start: at(12),
  end: at(13),
  reason: 'break',
  createdAt: '',
  updatedAt: '',
});
const onChanged = vi.fn();
const show = (windows: DayUnavailability[] = []) =>
  render(
    <DayRefereeBreaksPanel
      dayId="d1"
      date="2026-12-12"
      referees={referees}
      windows={windows}
      onChanged={onChanged}
    />
  );
const fill = () => {
  fireEvent.change(screen.getByLabelText('Début de la pause'), { target: { value: '12:00' } });
  fireEvent.change(screen.getByLabelText('Fin de la pause'), { target: { value: '13:00' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ajouter la pause' }));
};

beforeEach(() => {
  vi.clearAllMocks();
  api.addUnavailability.mockResolvedValue({});
  api.removeUnavailability.mockResolvedValue(true);
});
afterEach(cleanup);

describe('DayRefereeBreaksPanel', () => {
  it('une fenêtre break par arbitre coché', async () => {
    show();
    fireEvent.click(screen.getByLabelText('Tous les arbitres'));
    fireEvent.click(screen.getByLabelText('Bob'));
    fill();
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.addUnavailability).toHaveBeenCalledTimes(1);
    expect(api.addUnavailability).toHaveBeenCalledWith({
      dayId: 'd1',
      resource: 'referee',
      dayRefereeId: 'a',
      start: at(12),
      end: at(13),
      reason: 'break',
    });
  });

  it('pause déjà saisie : pas de doublon', async () => {
    show([win('w1', 'a')]);
    fill();
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.addUnavailability.mock.calls.map(c => c[0].dayRefereeId)).toEqual(['b']);
  });

  it('refus : message', async () => {
    api.addUnavailability.mockRejectedValue(new Error('x'));
    show();
    fill();
    expect((await screen.findByRole('alert')).textContent).toContain('Pause refusée pour 2');
  });

  it('pause d’une partie des arbitres : leurs noms', () => {
    show([win('w1', 'b')]);
    expect(screen.getByRole('listitem').textContent).toContain('Bob');
  });

  it('retrait groupé de la plage', async () => {
    show([win('w1', 'a'), win('w2', 'b')]);
    expect(screen.getByRole('listitem').textContent).toContain('Tous les arbitres');
    fireEvent.click(screen.getByRole('button', { name: /Retirer la pause/ }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(api.removeUnavailability.mock.calls.map(c => c[1])).toEqual(['w1', 'w2']);
  });
});
