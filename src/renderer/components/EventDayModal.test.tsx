// @vitest-environment jsdom
/**
 * Tests de composant - EventDayModal (journée multi-épreuves, #1714)
 * BPM - Escrime
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));
import { EventDayModal } from './EventDayModal';
import { stationElectron } from '../testUtils/stationBridge';
import { ApiError } from '../../shared/api/client';
import { Weapon, type Competition } from '../../shared/types';

const day = {
  id: 'd1',
  name: 'NEC',
  date: '2026-11-12',
  stripCount: 16,
  competitionIds: ['c1'],
  createdAt: '',
  updatedAt: '',
};
const competitions = [
  { id: 'c1', title: 'M15 Fleuret', weapon: Weapon.FOIL },
  { id: 'c2', title: 'M17 Épée', weapon: Weapon.EPEE },
] as unknown as Competition[];

let api: Record<string, ReturnType<typeof vi.fn>>;

beforeEach(() => {
  api = {
    list: vi.fn().mockResolvedValue([day]),
    create: vi.fn().mockResolvedValue({ ...day, id: 'd2', name: 'Autre' }),
    update: vi.fn(),
    delete: vi.fn(),
    setCompetitionDay: vi.fn().mockResolvedValue({ added: 2, updated: 0 }),
    listReferees: vi.fn().mockResolvedValue([
      {
        id: 'r1',
        eventDayId: 'd1',
        firstName: 'Anne',
        lastName: 'Martin',
        weapons: [Weapon.FOIL],
        createdAt: '',
        updatedAt: '',
      },
    ]),
    createReferee: vi.fn(),
    updateReferee: vi.fn(),
    deleteReferee: vi.fn(),
    syncReferees: vi.fn().mockResolvedValue({ added: 1, updated: 1 }),
    getOverview: vi.fn().mockResolvedValue({
      statuses: [
        {
          dayRefereeId: 'r1',
          state: 'busy',
          assignments: [
            {
              dayRefereeId: 'r1',
              competitionId: 'c1',
              competitionTitle: 'M15 Fleuret',
              refereeId: 'x',
              kind: 'pool',
              number: 2,
              strip: 3,
            },
          ],
        },
      ],
      conflicts: [],
    }),
    getBusyElsewhere: vi.fn(),
    getStripOccupation: vi.fn().mockResolvedValue([]),
    listUnavailabilities: vi.fn().mockResolvedValue([
      {
        id: 'w1',
        eventDayId: 'd1',
        resource: 'strip',
        dayRefereeId: null,
        strip: 4,
        start: new Date(2026, 10, 12, 15, 0).toISOString(),
        end: new Date(2026, 10, 12, 15, 30).toISOString(),
        reason: 'ceremony',
        createdAt: '',
        updatedAt: '',
      },
    ]),
    setRefereeCheckIn: vi.fn().mockResolvedValue({ competitionIds: [] }),
    setRefereeCompetitions: vi.fn().mockResolvedValue({ competitionIds: [] }),
    setRefereePresence: vi.fn().mockResolvedValue({ arrival: null, departure: null }),
    addUnavailability: vi.fn().mockResolvedValue({}),
    removeUnavailability: vi.fn().mockResolvedValue(true),
  };
  (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({ eventDay: api });
});

describe('EventDayModal', () => {
  it('arbitre fleuret, journée fleuret et épée : seules ses épreuves sont envoyées (#2497)', async () => {
    api.list.mockResolvedValue([{ ...day, competitionIds: ['c1', 'c2'] }]);
    render(<EventDayModal competitions={competitions} onClose={vi.fn()} />);
    await screen.findByText('Anne Martin');
    expect(screen.queryByRole('button', { name: 'M17 Épée' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'M15 Fleuret' }));
    await waitFor(() => expect(api.setRefereeCompetitions).toHaveBeenCalledWith('r1', []));
  });

  it('pointe un arbitre une fois et choisit ses épreuves ; refus affiché (#2497)', async () => {
    render(<EventDayModal competitions={competitions} onClose={vi.fn()} />);
    await screen.findByText('Anne Martin');
    api.setRefereeCheckIn.mockRejectedValueOnce(new Error('Refus du moteur'));
    const select = screen.getByRole('combobox', { name: /Anne Martin/ });
    fireEvent.change(select, { target: { value: 'present' } });
    expect(api.setRefereeCheckIn).toHaveBeenCalledWith('r1', true);
    expect(await screen.findByText('Refus du moteur')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'M15 Fleuret' }));
    await waitFor(() => expect(api.setRefereeCompetitions).toHaveBeenCalledWith('r1', []));
  });

  it('affiche la journée, ses épreuves et le statut commun des arbitres', async () => {
    render(<EventDayModal competitions={competitions} onClose={vi.fn()} />);
    expect(await screen.findByText('Anne Martin')).toBeInTheDocument();
    expect(screen.getByText(/Piste 3 · M15 Fleuret \(Poule 2\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /M15 Fleuret ·/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: /M17 Épée/ })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(screen.getByText('Aucun conflit.')).toBeInTheDocument();
  });

  it('fenêtre ouverte : arbitres et pistes relus toutes les 10 s, pas la journée (ADR-0121)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<EventDayModal competitions={competitions} onClose={vi.fn()} />);
      await screen.findByText('Anne Martin');
      const [referees, days] = [api.listReferees.mock.calls.length, api.list.mock.calls.length];
      await vi.advanceTimersByTimeAsync(10_000);
      expect(api.listReferees.mock.calls.length).toBeGreaterThan(referees);
      expect(api.list.mock.calls.length).toBe(days);
    } finally {
      vi.useRealTimers();
    }
  });

  it('épreuve répartie : détacher sa journée est refusé avec le texte traduit (ADR-0009)', async () => {
    api.setCompetitionDay.mockRejectedValue(new ApiError('day_split_locked', 'brut'));
    render(<EventDayModal competitions={competitions} onClose={vi.fn()} />);
    await screen.findByText('Anne Martin');
    fireEvent.click(screen.getByRole('button', { name: /M15 Fleuret ·/ }));
    expect(
      await screen.findByText('Épreuve répartie sur cette journée : retirer la répartition')
    ).toBeInTheDocument();
  });

  it('rattache une épreuve et reporte les arbitres', async () => {
    render(<EventDayModal competitions={competitions} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: /M17 Épée/ }));
    await waitFor(() => expect(api.setCompetitionDay).toHaveBeenCalledWith('c2', 'd1'));
    expect(await screen.findByText('2 arbitre(s) ajouté(s), 0 mis à jour')).toBeInTheDocument();
  });

  it('ajoute un arbitre avec ses armes', async () => {
    render(<EventDayModal competitions={competitions} onClose={vi.fn()} />);
    await screen.findByText('Anne Martin');
    fireEvent.change(screen.getByLabelText('Prénom'), { target: { value: 'Paul' } });
    // « Nom » : nom de la journée puis nom de famille de l'arbitre
    fireEvent.change(screen.getAllByLabelText('Nom').slice(-1)[0], {
      target: { value: 'Durand' },
    });
    // Première carte « Épée » : formulaire d'ajout (avant le tableau des arbitres)
    fireEvent.click(screen.getAllByRole('button', { name: 'Épée' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await waitFor(() =>
      expect(api.createReferee).toHaveBeenCalledWith('d1', {
        firstName: 'Paul',
        lastName: 'Durand',
        club: '',
        weapons: [Weapon.EPEE],
      })
    );
  });

  it('nouvelle épreuve créée dans la journée (#2369) : bouton, puis rattachements relus', async () => {
    const onNewCompetition = vi.fn();
    const { rerender } = render(
      <EventDayModal
        competitions={competitions}
        onClose={vi.fn()}
        onNewCompetition={onNewCompetition}
      />
    );
    fireEvent.click(await screen.findByTestId('event-day-new-competition'));
    expect(onNewCompetition).toHaveBeenCalledWith('d1');
    // Épreuve créée et rattachée : la liste change, les journées sont relues
    api.list.mockResolvedValue([{ ...day, competitionIds: ['c1', 'c3'] }]);
    const calls = api.list.mock.calls.length;
    rerender(
      <EventDayModal
        competitions={[
          ...competitions,
          { id: 'c3', title: 'M20 Sabre', weapon: Weapon.SABRE } as never,
        ]}
        onClose={vi.fn()}
        onNewCompetition={onNewCompetition}
      />
    );
    await waitFor(() => expect(api.list.mock.calls.length).toBeGreaterThan(calls));
    expect(await screen.findByRole('button', { name: /M20 Sabre/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('sans création possible : pas de bouton', async () => {
    render(<EventDayModal competitions={competitions} onClose={vi.fn()} />);
    await screen.findByText('Anne Martin');
    expect(screen.queryByTestId('event-day-new-competition')).toBeNull();
  });

  it('ouvre l’onglet Salle de la journée choisie (#2706)', async () => {
    const onOpenDay = vi.fn();
    const { unmount } = render(
      <EventDayModal competitions={competitions} onClose={vi.fn()} onOpenDay={onOpenDay} />
    );
    fireEvent.click(await screen.findByTestId('event-day-open-room'));
    expect(onOpenDay).toHaveBeenCalledWith({ id: 'd1', name: 'NEC' });
    unmount();
    render(<EventDayModal competitions={competitions} onClose={vi.fn()} />);
    await screen.findByText('Anne Martin');
    expect(screen.queryByTestId('event-day-open-room')).toBeNull();
  });

  it('présence d’un arbitre : arrivée et départ saisis en HH:MM, envoyés en instants (#2700)', async () => {
    render(<EventDayModal competitions={competitions} onClose={vi.fn()} />);
    const arrival = await screen.findByLabelText('Arrivée de Anne Martin');
    // Rien de changé : rien d'envoyé
    fireEvent.blur(screen.getByLabelText('Départ de Anne Martin'));
    expect(api.setRefereePresence).not.toHaveBeenCalled();
    fireEvent.change(arrival, { target: { value: '12:00' } });
    fireEvent.blur(arrival);
    await waitFor(() =>
      expect(api.setRefereePresence).toHaveBeenCalledWith(
        'd1',
        'r1',
        new Date(2026, 10, 12, 12, 0).toISOString(),
        null
      )
    );
  });

  it('présence enregistrée : arrivée et départ affichés en HH:MM (#2700)', async () => {
    const win = (reason: 'arrival' | 'departure', start: string | null, end: string | null) => ({
      id: reason,
      eventDayId: 'd1',
      resource: 'referee',
      dayRefereeId: 'r1',
      strip: null,
      start,
      end,
      reason,
      createdAt: '',
      updatedAt: '',
    });
    api.listUnavailabilities.mockResolvedValue([
      win('arrival', null, new Date(2026, 10, 12, 12, 0).toISOString()),
      win('departure', new Date(2026, 10, 12, 13, 0).toISOString(), null),
    ]);
    render(<EventDayModal competitions={competitions} onClose={vi.fn()} />);
    await waitFor(() =>
      expect(screen.getByLabelText('Arrivée de Anne Martin')).toHaveValue('12:00')
    );
    expect(screen.getByLabelText('Départ de Anne Martin')).toHaveValue('13:00');
  });

  it('présence refusée : message, champs remis à l’état enregistré', async () => {
    api.setRefereePresence.mockRejectedValueOnce(new Error('invalid_input'));
    render(<EventDayModal competitions={competitions} onClose={vi.fn()} />);
    const arrival = await screen.findByLabelText('Arrivée de Anne Martin');
    fireEvent.change(arrival, { target: { value: '18:00' } });
    fireEvent.blur(arrival);
    expect(await screen.findByText(/Présence refusée/)).toBeInTheDocument();
    expect(arrival).toHaveValue('');
  });

  it('pauses des arbitres : saisie dans la fenêtre Journées (#2712)', async () => {
    render(<EventDayModal competitions={competitions} onClose={vi.fn()} />);
    expect(await screen.findByRole('button', { name: 'Ajouter la pause' })).toBeInTheDocument();
  });

  it('fenêtres des pistes : listées, ajoutées, retirées (#2700)', async () => {
    render(<EventDayModal competitions={competitions} onClose={vi.fn()} />);
    expect(await screen.findByText(/15:00–\s*15:30 · Cérémonie/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Piste', { selector: 'select' }), {
      target: { value: '2' },
    });
    fireEvent.change(screen.getByLabelText('À'), { target: { value: '09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter la fenêtre' }));
    await waitFor(() =>
      expect(api.addUnavailability).toHaveBeenCalledWith({
        dayId: 'd1',
        resource: 'strip',
        strip: 2,
        start: null,
        end: new Date(2026, 10, 12, 9, 0).toISOString(),
        reason: 'warmup',
      })
    );
    const row = screen.getByText(/15:00–/).closest('li')!;
    fireEvent.click(row.querySelector('button')!);
    await waitFor(() => expect(api.removeUnavailability).toHaveBeenCalledWith('d1', 'w1'));
  });
});
