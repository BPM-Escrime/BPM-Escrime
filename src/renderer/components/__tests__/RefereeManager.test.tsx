// @vitest-environment jsdom
/**
 * Gestion des arbitres (docs/adr/0018) : chaque geste de l'écran passe par une commande du
 * contrat (registerReferees, updateRefereeDetails, setRefereeAvailability, unregisterReferee)
 * et l'historique par listRefereeMatches. Aucune écriture directe en base.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { RefereeManagerComponent } from '../RefereeManager';
import { fakeApiBridge } from '../../testUtils/apiBridge';
import { frT } from '../../testUtils/i18nMock';
import {
  Gender,
  MatchStatus,
  type Competition,
  type Match,
  type Referee,
} from '../../../shared/types';

vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));
const showToast = vi.fn();
vi.mock('../Toast', () => ({ useToast: () => ({ showToast }) }));

const referee = (id: string, firstName: string, lastName: string, status: Referee['status']) =>
  ({
    id,
    ref: Number(id.slice(1)),
    firstName,
    lastName,
    gender: Gender.MALE,
    nationality: 'FRA',
    club: 'Paris',
    status,
    createdAt: new Date(),
    updatedAt: new Date(),
  }) as Referee;

const dto = (r: Partial<Referee> & { id: string; lastName: string }) => ({
  ref: 9,
  firstName: '',
  gender: 'M',
  club: null,
  license: null,
  nationality: 'FRA',
  region: null,
  category: null,
  status: 'unavailable',
  ...r,
});

const competition = { id: 'c1', title: 'Open', settings: {} } as unknown as Competition;

type Fn = Mock<(...args: any[]) => any>;
let api: Record<string, Fn>;
let db: Record<string, Fn>;
let onRefereesChange: Fn;

beforeEach(() => {
  showToast.mockReset();
  onRefereesChange = vi.fn();
  api = {
    registerReferees: vi.fn(async (input: any) => ({
      dryRun: false,
      referees: input.referees.map((r: any, i: number) => dto({ id: `n${i}`, ...r })),
      duplicates: [],
    })),
    updateRefereeDetails: vi.fn(async (input: any) => ({
      dryRun: false,
      referee: dto({ id: input.refereeId, lastName: 'x' }),
    })),
    setRefereeAvailability: vi.fn(async () => ({
      dryRun: false,
      status: 'available',
      updated: 1,
      unknown: [],
    })),
    unregisterReferee: vi.fn(async (input: any) => ({ dryRun: false, refereeId: input.refereeId })),
    listRefereeMatches: vi.fn(async () => [
      {
        matchId: 'm1',
        matchNumber: 3,
        poolName: 'Poule 1',
        fencerAName: 'DUPONT Ana',
        fencerBName: 'MARTIN Léo',
        scoreA: 5,
        scoreB: 2,
        status: 'finished',
        refereeId: 'r1',
        refereeName: 'Jean Arbitre',
      },
    ]),
  };
  // Écritures de table : ne doivent plus être appelées par l'écran
  db = {
    createReferee: vi.fn(),
    updateReferee: vi.fn(),
    deleteReferee: vi.fn(),
    getMatchesWithReferees: vi.fn(),
  };
  (window as any).electronAPI = { db, api: fakeApiBridge(api) };
});

afterEach(() => {
  delete (window as any).electronAPI;
  for (const fn of Object.values(db)) expect(fn).not.toHaveBeenCalled();
});

const renderManager = (referees: Referee[]) =>
  render(
    <RefereeManagerComponent
      competition={competition}
      referees={referees}
      pools={[]}
      matches={[]}
      onRefereesChange={onRefereesChange}
      onAssignmentsChange={vi.fn()}
    />
  );

const rowOf = (name: string) => screen.getByText(name).closest('tr') as HTMLElement;

describe('Gestion des arbitres par les commandes du contrat (docs/adr/0018)', () => {
  it('ajout par la touche Entrée : prénom et nom séparés, arbitre ajouté à la liste', async () => {
    renderManager([]);
    fireEvent.change(screen.getByPlaceholderText('Prénom Nom *'), {
      target: { value: 'Ana Maria Dupont' },
    });
    fireEvent.change(screen.getByPlaceholderText('Club'), { target: { value: 'Lyon' } });
    fireEvent.keyDown(screen.getByPlaceholderText('Club'), { key: 'Enter' });
    await waitFor(() => expect(api.registerReferees).toHaveBeenCalledTimes(1));
    expect(api.registerReferees.mock.calls[0][0]).toEqual({
      competitionId: 'c1',
      referees: [
        expect.objectContaining({
          firstName: 'Ana Maria',
          lastName: 'Dupont',
          club: 'Lyon',
          nationality: 'FRA',
        }),
      ],
    });
    await waitFor(() => expect(onRefereesChange).toHaveBeenCalled());
    expect(onRefereesChange.mock.calls[0][0]).toEqual([
      expect.objectContaining({ id: 'n0', lastName: 'Dupont', club: 'Lyon' }),
    ]);
  });

  it('nom vide : message, aucune commande', async () => {
    renderManager([]);
    fireEvent.click(screen.getByRole('button', { name: '+ Ajouter' }));
    expect(await screen.findByText('Le nom est obligatoire')).toBeInTheDocument();
    expect(api.registerReferees).not.toHaveBeenCalled();
  });

  it('modification : identité envoyée à updateRefereeDetails', async () => {
    renderManager([referee('r1', 'Jean', 'Arbitre', 'available')]);
    fireEvent.click(within(rowOf('Jean Arbitre')).getByRole('button', { name: 'Modifier' }));
    fireEvent.change(screen.getByPlaceholderText('Prénom Nom *'), {
      target: { value: 'Jean Durand' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(api.updateRefereeDetails).toHaveBeenCalledTimes(1));
    expect(api.updateRefereeDetails.mock.calls[0][0]).toEqual({
      competitionId: 'c1',
      refereeId: 'r1',
      details: expect.objectContaining({ firstName: 'Jean', lastName: 'Durand', club: 'Paris' }),
    });
    await waitFor(() =>
      expect(onRefereesChange.mock.calls[0][0][0]).toMatchObject({ lastName: 'Durand' })
    );
  });

  it('pointage d’un arbitre : setRefereeAvailability', async () => {
    renderManager([referee('r1', 'Jean', 'Arbitre', 'unavailable')]);
    fireEvent.click(within(rowOf('Jean Arbitre')).getByRole('button', { name: 'Pointer' }));
    await waitFor(() =>
      expect(api.setRefereeAvailability).toHaveBeenCalledWith({
        competitionId: 'c1',
        refereeIds: ['r1'],
        available: true,
      })
    );
    await waitFor(() =>
      expect(onRefereesChange.mock.calls[0][0][0]).toMatchObject({ status: 'available' })
    );
  });

  it('« Tout pointer » : une seule commande pour tous les non pointés', async () => {
    renderManager([
      referee('r1', 'Jean', 'Arbitre', 'unavailable'),
      referee('r2', 'Paul', 'Juge', 'available'),
      referee('r3', 'Lise', 'Pointe', 'unavailable'),
    ]);
    fireEvent.click(screen.getByRole('button', { name: /Tout pointer/ }));
    await waitFor(() => expect(api.setRefereeAvailability).toHaveBeenCalledTimes(1));
    expect(api.setRefereeAvailability.mock.calls[0][0]).toEqual({
      competitionId: 'c1',
      refereeIds: ['r1', 'r3'],
      available: true,
    });
    await waitFor(() =>
      expect(onRefereesChange.mock.calls[0][0].map((r: Referee) => r.status)).toEqual([
        'available',
        'available',
        'available',
      ])
    );
  });

  it('suppression : unregisterReferee, arbitre retiré de la liste', async () => {
    renderManager([referee('r1', 'Jean', 'Arbitre', 'available')]);
    fireEvent.click(within(rowOf('Jean Arbitre')).getByRole('button', { name: 'Supprimer' }));
    await waitFor(() =>
      expect(api.unregisterReferee).toHaveBeenCalledWith({ competitionId: 'c1', refereeId: 'r1' })
    );
    await waitFor(() => expect(onRefereesChange).toHaveBeenCalledWith([]));
  });

  it('suppression refusée par le moteur (match en cours) : message, liste inchangée', async () => {
    api.unregisterReferee.mockRejectedValueOnce(
      new Error('Arbitre d’un match en cours : désinscription refusée')
    );
    renderManager([referee('r1', 'Jean', 'Arbitre', 'available')]);
    fireEvent.click(within(rowOf('Jean Arbitre')).getByRole('button', { name: 'Supprimer' }));
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        'Arbitre d’un match en cours : désinscription refusée',
        'error'
      )
    );
    expect(onRefereesChange).not.toHaveBeenCalled();
  });

  it('historique : lu par listRefereeMatches', async () => {
    renderManager([referee('r1', 'Jean', 'Arbitre', 'available')]);
    fireEvent.click(screen.getByRole('button', { name: 'Historique' }));
    await waitFor(() =>
      expect(api.listRefereeMatches).toHaveBeenCalledWith({ competitionId: 'c1' })
    );
    expect(await screen.findByText('DUPONT Ana')).toBeInTheDocument();
    expect(screen.getByText('5 – 2')).toBeInTheDocument();
  });

  it('présence datée de la journée (#2700) : « Arrive à 12:00 » sur la ligne de l’arbitre', async () => {
    api.listRefereeAbsences = vi.fn(async () => ({
      r1: [
        {
          id: 'w1',
          eventDayId: 'd1',
          resource: 'referee',
          dayRefereeId: 'dr1',
          strip: null,
          start: null,
          end: new Date(2026, 11, 12, 12, 0).toISOString(),
          reason: 'arrival',
          createdAt: '',
          updatedAt: '',
        },
      ],
    }));
    renderManager([referee('r1', 'Jean', 'Arbitre', 'available')]);
    expect((await screen.findAllByText('Arrive à 12:00')).length).toBeGreaterThan(0);
    expect(api.listRefereeAbsences).toHaveBeenCalledWith({ competitionId: 'c1' });
  });

  it('affectation automatique (#2700, RG-A04) : un arbitre pas encore arrivé n’est pas proposé', async () => {
    const window = (end: string) => ({
      id: 'w1',
      eventDayId: 'd1',
      resource: 'referee',
      dayRefereeId: 'dr1',
      strip: null,
      start: null,
      end,
      reason: 'arrival',
      createdAt: '',
      updatedAt: '',
    });
    api.listRefereeAbsences = vi.fn(async () => ({
      r1: [window(new Date(Date.now() + 3 * 3_600_000).toISOString())],
    }));
    const fencer = (id: string, club: string) => ({ id, firstName: id, lastName: id, club });
    const match = {
      id: 'm1',
      number: 1,
      status: MatchStatus.NOT_STARTED,
      fencerA: fencer('f1', 'Lyon'),
      fencerB: fencer('f2', 'Nice'),
    } as unknown as Match;
    const onAssignmentsChange = vi.fn();
    render(
      <RefereeManagerComponent
        competition={competition}
        referees={[
          referee('r1', 'Jean', 'Retard', 'available'),
          referee('r2', 'Paul', 'Present', 'available'),
        ]}
        pools={[]}
        matches={[match]}
        onRefereesChange={onRefereesChange}
        onAssignmentsChange={onAssignmentsChange}
      />
    );
    expect((await screen.findAllByText(/^Arrive à/)).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Assignations' }));
    fireEvent.click(screen.getByRole('button', { name: 'Assignation Automatique' }));
    await waitFor(() => expect(onAssignmentsChange).toHaveBeenCalled());
    const assigned: Map<string, Referee> =
      onAssignmentsChange.mock.calls[onAssignmentsChange.mock.calls.length - 1][0];
    expect(assigned.get('m1')?.id).toBe('r2');
  });
});

describe('Onglet Arbitres : rôles et réglages d’affectation', () => {
  it('un choix de rôle par arbitre du match (docs/adr/0084 §9)', async () => {
    api.assignReferee = vi.fn(async () => ({ dryRun: false }));
    const referees = [
      referee('r1', 'Jean', 'Principal', 'available'),
      referee('r2', 'Paul', 'Second', 'available'),
      referee('r3', 'Lise', 'Video', 'available'),
    ];
    const match = {
      id: 'm1',
      number: 1,
      round: 8,
      status: MatchStatus.NOT_STARTED,
      fencerA: { id: 'f1', firstName: 'Ana', lastName: 'DUPONT' },
      fencerB: { id: 'f2', firstName: 'Léo', lastName: 'MARTIN' },
      referee: referees[0],
      refereeRoles: [
        { referee: referees[0], role: 'P' },
        { referee: referees[1], role: 'A' },
        { referee: referees[2], role: 'V' },
      ],
    } as unknown as Match;
    render(
      <RefereeManagerComponent
        competition={competition}
        referees={referees}
        pools={[]}
        matches={[match]}
        onRefereesChange={onRefereesChange}
        onAssignmentsChange={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Assignations' }));

    // Un choix de rôle par arbitre non principal, à son rôle enregistré
    const second = await screen.findByRole('combobox', { name: 'Rôle de Second Paul' });
    const video = screen.getByRole('combobox', { name: 'Rôle de Video Lise' });
    expect(second).toHaveValue('A');
    expect(video).toHaveValue('V');
    // Le principal (P) se choisit par le sélecteur du match, sans second choix de rôle
    expect(screen.getByRole('combobox', { name: 'Arbitre' })).toHaveValue('r1');

    fireEvent.change(second, { target: { value: 'V' } });
    await waitFor(() =>
      expect(api.assignReferee).toHaveBeenCalledWith({
        competitionId: 'c1',
        matchId: 'm1',
        refereeId: 'r2',
        role: 'V',
      })
    );
  });

  it('réglages enregistrés dans l’épreuve : chaque changement envoie setRefereeingSettings (docs/adr/0014)', async () => {
    api.setRefereeingSettings = vi.fn(async () => ({ dryRun: false }));
    renderManager([referee('r1', 'Jean', 'Arbitre', 'available')]);
    fireEvent.click(screen.getByRole('button', { name: 'Assignations' }));
    const box = (key: string) =>
      screen.getByRole('checkbox', { name: frT(`refereeManager.${key}`) });
    const [consecutive, rest] = screen.getAllByRole('spinbutton');
    const changes: Array<[() => void, object]> = [
      [() => fireEvent.click(box('avoid_club')), { neutrality: { club: false } }],
      [() => fireEvent.click(box('neutral_nationality')), { neutrality: { nationality: true } }],
      [() => fireEvent.click(box('neutral_region')), { neutrality: { region: true } }],
      [() => fireEvent.click(box('balance')), { balance: false }],
      [
        () => fireEvent.change(consecutive, { target: { value: '5' } }),
        { maxConsecutiveMatches: 5 },
      ],
      [() => fireEvent.change(rest, { target: { value: '20' } }), { minRestTimeMinutes: 20 }],
    ];
    for (const [change, patch] of changes) {
      api.setRefereeingSettings.mockClear();
      change();
      await waitFor(() => expect(api.setRefereeingSettings).toHaveBeenCalledTimes(1));
      const sent = api.setRefereeingSettings.mock.calls[0][0];
      expect(sent).toMatchObject({ competitionId: 'c1', ...patch });
    }
  });

  it('arbitre du même club qu’un tireur : avertissement de neutralité (docs/adr/0014)', () => {
    const paris = referee('r1', 'Jean', 'Arbitre', 'available');
    const bout = (club: string) =>
      ({
        id: 'm1',
        number: 1,
        round: 8,
        status: MatchStatus.NOT_STARTED,
        fencerA: { id: 'f1', firstName: 'Ana', lastName: 'DUPONT', club },
        fencerB: { id: 'f2', firstName: 'Léo', lastName: 'MARTIN', club: 'Nice' },
        referee: paris,
      }) as unknown as Match;
    const view = (club: string) => (
      <RefereeManagerComponent
        competition={competition}
        referees={[paris]}
        pools={[]}
        matches={[bout(club)]}
        onRefereesChange={onRefereesChange}
        onAssignmentsChange={vi.fn()}
      />
    );
    const warning = frT('refereeManager.conflict_warning', {
      reasons: frT('refereeManager.reason_club'),
    });
    const { rerender } = render(view('Lyon'));
    fireEvent.click(screen.getByRole('button', { name: 'Assignations' }));
    expect(screen.queryByText(warning)).toBeNull();
    rerender(view('Paris'));
    expect(screen.getByText(warning)).toBeInTheDocument();
  });

  it('affectation automatique : assistant posé si le réglage le demande (docs/adr/0084 §3)', () => {
    const referees = [
      referee('r1', 'Jean', 'Un', 'available'),
      referee('r2', 'Paul', 'Deux', 'available'),
    ];
    const match = {
      id: 'm1',
      number: 1,
      round: 8,
      status: MatchStatus.NOT_STARTED,
      fencerA: { id: 'f1', firstName: 'Ana', lastName: 'DUPONT' },
      fencerB: { id: 'f2', firstName: 'Léo', lastName: 'MARTIN' },
    } as unknown as Match;
    const onAssignmentsChange = vi.fn();
    render(
      <RefereeManagerComponent
        competition={
          {
            ...competition,
            settings: { refereeing: { roles: { assistant: { pools: false, fromRound: 8 } } } },
          } as unknown as Competition
        }
        referees={referees}
        pools={[]}
        matches={[match]}
        onRefereesChange={onRefereesChange}
        onAssignmentsChange={onAssignmentsChange}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Assignations' }));
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(frT('refereeManager.auto_assign')) })
    );
    const [assigned, extras] = onAssignmentsChange.mock.calls[0];
    const list = extras.get('m1');
    expect(list.map((e: { role: string }) => e.role)).toEqual(['P', 'A']);
    expect(list[0].refereeId).toBe(assigned.get('m1').id);
    expect(list[1].refereeId).not.toBe(list[0].refereeId);
  });

  it('affectation automatique en poule : un seul assistant pour la poule (docs/adr/0084 §1, §3)', () => {
    const referees = [
      referee('r1', 'Jean', 'Un', 'available'),
      referee('r2', 'Paul', 'Deux', 'available'),
      referee('r3', 'Lise', 'Trois', 'available'),
    ];
    const matches = ['m1', 'm2'].map(
      (id, i) =>
        ({
          id,
          number: i + 1,
          poolId: 'p1',
          status: MatchStatus.NOT_STARTED,
          fencerA: { id: 'f1', firstName: 'Ana', lastName: 'DUPONT' },
          fencerB: { id: 'f2', firstName: 'Léo', lastName: 'MARTIN' },
        }) as unknown as Match
    );
    const onAssignmentsChange = vi.fn();
    render(
      <RefereeManagerComponent
        competition={
          {
            ...competition,
            settings: { refereeing: { roles: { assistant: { pools: true, fromRound: null } } } },
          } as unknown as Competition
        }
        referees={referees}
        pools={[{ id: 'p1', number: 1, fencers: [], matches } as never]}
        matches={matches}
        onRefereesChange={onRefereesChange}
        onAssignmentsChange={onAssignmentsChange}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Assignations' }));
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(frT('refereeManager.auto_assign')) })
    );
    const extras = onAssignmentsChange.mock.calls[0][1];
    expect(extras.get('m1').map((e: { role: string }) => e.role)).toEqual(['P', 'A']);
    expect(extras.get('m2')).toEqual(extras.get('m1'));
  });
});
