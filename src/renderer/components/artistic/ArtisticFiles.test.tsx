// @vitest-environment jsdom
/**
 * Fichiers de l'onglet Résultats (docs/adr/0128 § 3) : tireurs .txt et .fff par les générateurs
 * existants, .bpm par le contrat, refus sur un poste client, avertissement de données personnelles.
 */
import '@testing-library/jest-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { Category, Gender, Weapon, type Competition } from '../../../shared/types';
import { fakePlatform } from '../../../shared/platform/testing';
import { PlatformProvider } from '../../platform/PlatformContext';
import type { ArtisticFencerDTO } from '../../hooks/useArtisticFencers';

vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
const toast = vi.hoisted(() => ({ showToast: vi.fn(), showActionableError: vi.fn() }));
vi.mock('../Toast', () => ({ useToast: () => toast }));
const client = vi.hoisted(() => ({
  query: vi.fn(),
  call: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
}));
vi.mock('../../api/BpmClientContext', () => ({ useBpmClient: () => client }));

import ArtisticFiles from './ArtisticFiles';

const fencer = {
  id: 'f1',
  ref: 1,
  lastName: 'Dupont',
  firstName: 'Zoé',
  birthDate: '2000-06-07T00:00:00.000Z',
  gender: 'F',
  nationality: 'FRA',
  club: 'Rennes',
  license: '123',
  ranking: null,
  status: 'R',
  finalRanking: 1,
} as unknown as ArtisticFencerDTO;

let connection: { status: string } | Error | null;
let competitionFile: () => Promise<unknown>;
const saveFile = vi.fn(async (_request: any) => true);

beforeEach(() => {
  vi.clearAllMocks();
  connection = { status: 'disconnected' };
  competitionFile = async () => ({ fileName: 'Kata.bpm', content: 'YQ==' });
  client.query.mockImplementation(async (name: string) => {
    if (name === 'getClientConnection') {
      // null : réponse jamais revenue
      return connection === null ? new Promise(() => undefined) : connection;
    }
    return name === 'getCompetitionFile' ? competitionFile() : undefined;
  });
});

const show = (weapon = Weapon.LASER, fencers = [fencer]) =>
  render(
    <PlatformProvider platform={{ ...fakePlatform(), saveFile }}>
      <ArtisticFiles
        competition={
          {
            id: 'c1',
            title: 'Kata',
            date: new Date('2027-01-10'),
            weapon,
            gender: Gender.MIXED,
            category: Category.SENIOR,
          } as Competition
        }
        fencers={fencers}
      />
    </PlatformProvider>
  );

describe('liste des tireurs', () => {
  it.each([
    ['sabre', Weapon.LASER],
    ['', Weapon.CUSTOM],
  ])('.fff : arme « %s », liste d’engagés sans résultat', async (arme, weapon) => {
    show(weapon);
    const group = screen.getByRole('group', { name: 'exportCenter.fencers' });
    fireEvent.click(within(group).getByText('exportCenter.list_fff'));
    await waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
    const { suggestedName, content } = saveFile.mock.calls[0][0];
    expect(suggestedName).toMatch(/_Kata\.fff$/);
    // latin-1 : égal à Windows-1252 pour ces lettres
    const lines = new TextDecoder('windows-1252').decode(content).split('\r\n');
    expect(lines[0]).toBe('FFF;WIN;COMPETITION;Kata');
    expect(lines[1].split(';')[1]).toBe(arme);
    expect(lines[2]).toBe('DUPONT,Zoé,7/6/2000,F,FRA;;123,,Rennes,,,;1,');
    expect(lines).toHaveLength(3);
  });

  it('.txt : tireurs de l’épreuve, sans note ni rang de l’épreuve', async () => {
    show();
    fireEvent.click(screen.getByText('exportCenter.list_txt'));
    await waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
    const { suggestedName, content } = saveFile.mock.calls[0][0];
    expect(suggestedName).toMatch(/_Kata\.txt$/);
    expect(content).toContain('DUPONT');
    expect(content).toContain('Nombre de tireurs : 1');
    // Classement du tireur absent : tiret, jamais son rang final
    expect(content.split('\n').find((l: string) => l.includes('DUPONT'))).toMatch(/- +$/);
  });

  it('aucun tireur : pas de groupe, comme en sportif', () => {
    show(Weapon.LASER, []);
    expect(screen.queryByText('exportCenter.list_txt')).toBeNull();
    expect(screen.getByText('competition.save_progress_bpm')).toBeInTheDocument();
  });
});

it('.bpm dans un groupe « Compétition » à part', () => {
  show();
  const group = screen.getByRole('group', { name: 'competition.export_section' });
  expect(within(group).getByText('competition.save_progress_bpm')).toBeInTheDocument();
  expect(within(group).queryByText('exportCenter.list_txt')).toBeNull();
});

it('avertissement de données personnelles affiché', () => {
  show();
  expect(screen.getByRole('note')).toHaveTextContent('privacy.export_warning');
});

describe('sauvegarde .bpm', () => {
  const button = () => screen.getByText('competition.save_progress_bpm').closest('button')!;
  const ready = () => waitFor(() => expect(button()).not.toHaveAttribute('aria-disabled', 'true'));

  it('contenu du contrat, enregistré par la plateforme', async () => {
    show();
    await ready();
    fireEvent.click(button());
    await waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
    expect(client.query).toHaveBeenCalledWith('getCompetitionFile', { competitionId: 'c1' });
    expect(saveFile.mock.calls[0][0]).toMatchObject({
      suggestedName: 'Kata.bpm',
      filters: [{ extensions: ['bpm'] }],
    });
    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith(expect.any(String), 'success')
    );
  });

  it('refus du contrat : annoncé, rien d’enregistré', async () => {
    const refusal = new Error('permission_denied');
    competitionFile = () => Promise.reject(refusal);
    show();
    await ready();
    fireEvent.click(button());
    await waitFor(() =>
      expect(toast.showActionableError).toHaveBeenCalledWith(
        'messages.export_competition_failed',
        refusal
      )
    );
    expect(saveFile).not.toHaveBeenCalled();
  });

  it.each([
    ['poste client connecté', { status: 'connected' }],
    ['état encore inconnu', null],
  ])('%s : même refus qu’en sportif, rien ne part', async (_name, state) => {
    connection = state;
    show();
    await waitFor(() => expect(client.query).toHaveBeenCalledWith('getClientConnection', {}));
    await Promise.resolve();
    expect(button()).toHaveAttribute('aria-disabled', 'true');
    expect(button()).toHaveAccessibleDescription(/client\.server_only/);
    fireEvent.click(button());
    expect(client.query).not.toHaveBeenCalledWith('getCompetitionFile', expect.anything());
  });
});
