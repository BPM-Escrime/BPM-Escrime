// @vitest-environment jsdom
/**
 * Tests de composant - NewCompetitionModal
 * BPM - Escrime
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import NewCompetitionModal from './NewCompetitionModal';
import { Category, Gender, Weapon } from '../../shared/types';
import { fakeApiBridge } from '../testUtils/apiBridge';

const setup = () => {
  const onCreate = vi.fn();
  const onClose = vi.fn();
  const { container } = render(<NewCompetitionModal onCreate={onCreate} onClose={onClose} />);
  return { onCreate, onClose, container };
};

/**
 * Fichier choisi par le dialogue (plateforme Electron), décodé par la requête
 * listFederalFiles du contrat (#2134)
 */
function mockFederalFiles(fileName: string, files: Array<{ name: string; content: string }>) {
  (window as unknown as { electronAPI: unknown }).electronAPI = {
    dialog: {
      openFile: vi.fn().mockResolvedValue({ filePath: fileName, bytes: new Uint8Array([1]) }),
    },
    api: {
      invoke: vi.fn(async (name: string) =>
        name === 'listFederalFiles' ? { ok: true, data: files } : { ok: true, data: null }
      ),
    },
  };
}

const DEFAULT_JURY = { count: 5, presidentScores: true };

describe('NewCompetitionModal', () => {
  it('crée une compétition avec le titre saisi', () => {
    const { onCreate, container } = setup();
    fireEvent.change(screen.getByPlaceholderText('newCompetition.title_ph'), {
      target: { value: 'Mon Open' },
    });
    fireEvent.submit(container.querySelector('form')!);
    expect(onCreate).toHaveBeenCalledTimes(1);
    const data = onCreate.mock.calls[0][0];
    expect(data.title).toBe('Mon Open');
    expect(data.weapon).toBe(Weapon.EPEE);
    expect(data.date).toBeInstanceOf(Date);
  });

  it('génère un titre par défaut si vide', () => {
    const { onCreate, container } = setup();
    fireEvent.submit(container.querySelector('form')!);
    expect(onCreate.mock.calls[0][0].title).toMatch(/^Compétition du/);
  });

  it('propriétés saisies à la création : appliquées à cette compétition seulement', () => {
    const { onCreate, container } = setup();
    fireEvent.click(screen.getByText('competitionHeader.properties'));
    const propsTitle = document.getElementById('title') as HTMLInputElement;
    fireEvent.change(propsTitle, { target: { value: 'Titre via propriétés' } });
    fireEvent.click(screen.getByText('properties.save'));
    // La modale Propriétés se ferme après enregistrement, la création reste ouverte
    expect(document.getElementById('title')).toBeNull();
    fireEvent.submit(container.querySelector('form')!);
    expect(onCreate.mock.calls[0][0].title).toBe('Titre via propriétés');
  });

  it('ni un clic à côté ni Échap ne ferment la modale ; la croix la ferme', () => {
    const { onClose, container } = setup();
    fireEvent.click(container.querySelector('.modal-overlay')!);
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.keyDown(container.querySelector('.modal')!, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('actions.close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('le bouton annuler ferme la modale', () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByText('actions.cancel'));
    expect(onClose).toHaveBeenCalled();
  });

  it("pré-remplit et verrouille les champs depuis le .zip de l'extranet (#1938)", async () => {
    const xml =
      '<BaseCompetitionParEquipes Type="E" Date="20.06.2027" Annee="2026 - 2027" TitreLong="Nationale exemple" Categorie="SENIOR" Domaine="C" Sexe="F" Arme="S" ID="654321" Championnat="FFE" Appel="8:30"><Tireurs>' +
      [1, 2, 3, 4]
        .map(
          i =>
            `<Tireur Nom="NOM${i}" Prenom="P${i}" Licence="90000${i}" Sexe="F" Club="CLUB" Equipe="CLUB 1"/>`
        )
        .join('') +
      '</Tireurs><Arbitres/><Equipes/></BaseCompetitionParEquipes>';
    mockFederalFiles('EXEMPLE_equ.zip', [{ name: 'EngardeSDSENIOR.xml', content: xml }]);
    const { onCreate, container } = setup();
    fireEvent.click(screen.getByText('federalImport.choose'));
    await waitFor(() => expect(screen.getByTestId('federal-import-panel')).toBeInTheDocument());

    await waitFor(() =>
      expect(screen.getByPlaceholderText('newCompetition.title_ph')).toHaveValue(
        'Nationale exemple'
      )
    );
    expect(container.querySelector('input[type="date"]')).toBeDisabled();
    expect(container.querySelector('#new-competition-check_in')).toHaveValue('08');
    expect(screen.getAllByLabelText('time.minutes')[0]).toHaveValue('30');

    fireEvent.submit(container.querySelector('form')!);
    const [data, imported] = onCreate.mock.calls[0];
    expect(data).toMatchObject({
      weapon: Weapon.SABRE,
      gender: Gender.FEMALE,
      category: Category.SENIOR,
      isTeamEvent: true,
    });
    expect(data.settings.federal).toMatchObject({ id: '654321', season: '2026 - 2027' });
    expect(data.settings.schedule).toEqual({ checkIn: '08:30' });
    expect(data.settings.teamReserveCount).toBe(1);
    expect(imported.fencers).toHaveLength(4);
    expect(imported.teams).toEqual([
      expect.objectContaining({ name: 'CLUB 1', members: expect.any(Array) }),
    ]);
  });
  it("niveau GREG de l'import visible et modifiable dans Propriétés à la création (#1328)", async () => {
    const xml =
      '<BaseCompetitionIndividuelle Date="20.06.2027" Annee="2026 - 2027" TitreLong="Circuit national" Categorie="SENIOR" Domaine="N" Sexe="M" Arme="E" ID="123456" Championnat="FFE"><Tireurs>' +
      '<Tireur Nom="NOM1" Prenom="P1" Licence="900001" Sexe="M" Club="CLUB"/>' +
      '</Tireurs><Arbitres/></BaseCompetitionIndividuelle>';
    mockFederalFiles('EXEMPLE.xml', [{ name: 'EXEMPLE.xml', content: xml }]);
    const { onCreate, container } = setup();
    fireEvent.click(screen.getByText('federalImport.choose'));
    await waitFor(() =>
      expect(screen.getByPlaceholderText('newCompetition.title_ph')).toHaveValue('Circuit national')
    );

    fireEvent.click(screen.getByText('competitionHeader.properties'));
    const level = document.getElementById('greg-level') as HTMLSelectElement;
    expect(level).toHaveValue('CN');
    fireEvent.change(level, { target: { value: 'F' } });
    fireEvent.click(screen.getByText('properties.save'));

    fireEvent.submit(container.querySelector('form')!);
    expect(onCreate.mock.calls[0][0].settings.gregLevel).toBe('F');
  });

  it('format artistique : profil transmis, arme laser ou à la carte (docs/adr/0088)', () => {
    const { onCreate, container } = setup();
    fireEvent.change(screen.getByLabelText('artistic.format'), {
      target: { value: 'laser-asl-ffe-2026-2027' },
    });
    fireEvent.submit(container.querySelector('form')!);
    expect(onCreate.mock.calls[0][0].weapon).toBe(Weapon.LASER);
    expect(document.getElementById('new-competition-weapon')).toBeDisabled();
    expect(onCreate.mock.calls[0][2]).toEqual({
      artisticProfileId: 'laser-asl-ffe-2026-2027',
      artisticJury: DEFAULT_JURY,
    });
  });

  it('format artistique : nombre de juges et président noteur transmis (ADR-0127 § 2)', () => {
    const { onCreate, container } = setup();
    expect(screen.queryByLabelText('artistic.judge_count')).toBeNull();
    fireEvent.change(screen.getByLabelText('artistic.format'), {
      target: { value: 'laser-asl-ffe-2026-2027' },
    });
    fireEvent.change(screen.getByLabelText('artistic.judge_count'), { target: { value: '3' } });
    fireEvent.click(screen.getByLabelText('artistic.president_scores'));
    fireEvent.submit(container.querySelector('form')!);
    expect(onCreate.mock.calls[0][2]).toEqual({
      artisticProfileId: 'laser-asl-ffe-2026-2027',
      artisticJury: { count: 3, presidentScores: false },
    });
    // Ni niveau ni catégorie de prestation transmis : rien de tel n'est enregistré
    expect(JSON.stringify(onCreate.mock.calls[0][2])).not.toMatch(/level|category/i);
  });

  it('format classique : arme à la carte ; sportif : aucun profil transmis', () => {
    const a = setup();
    fireEvent.change(screen.getByLabelText('artistic.format'), {
      target: { value: 'classical-ffe-2024-v4.1' },
    });
    fireEvent.submit(a.container.querySelector('form')!);
    expect(a.onCreate.mock.calls[0][0].weapon).toBe(Weapon.CUSTOM);
    expect(a.onCreate.mock.calls[0][2]).toEqual({
      artisticProfileId: 'classical-ffe-2024-v4.1',
      artisticJury: DEFAULT_JURY,
    });
  });

  it('format SL artistique /20 : arme laser, profil transmis (docs/adr/0124)', () => {
    const { onCreate, container } = setup();
    fireEvent.change(screen.getByLabelText('artistic.format'), {
      target: { value: 'laser-art-proposal-2026' },
    });
    fireEvent.submit(container.querySelector('form')!);
    expect(onCreate.mock.calls[0][0].weapon).toBe(Weapon.LASER);
    expect(onCreate.mock.calls[0][2]).toEqual({
      artisticProfileId: 'laser-art-proposal-2026',
      artisticJury: DEFAULT_JURY,
    });
  });

  it('règlements génériques : officiel notable et personnalisés notables seulement (ADR-0125 § 6)', async () => {
    const personal = (id: string, scorable: boolean) => ({
      id,
      name: id,
      builtin: false,
      scorable,
      revision: 3,
    });
    (window as unknown as { electronAPI: unknown }).electronAPI = {
      api: fakeApiBridge({
        listArtisticProfiles: () => [
          { id: 'laser-asl-ffe-2026-2027', label: 'Publié' },
          {
            id: 'choreo-laser-2026-2027-r2',
            label: 'Chorégraphie r2',
            criteria: [],
            discipline: 'laser_choreography',
          },
          {
            id: 'classical-ffe-v4.1-r2',
            label: 'Classique r2',
            criteria: [],
            discipline: 'classical',
          },
          {
            id: 'kata-laser-2026-2027-r2',
            label: 'Kata',
            criteria: [],
            discipline: 'laser_kata',
          },
        ],
        listRulesProfiles: () => [
          { ...personal('kata-laser-2026-2027', false), builtin: true, revision: null },
          { ...personal('classical-ffe-v4.1-r2', true), builtin: true, revision: null },
          { ...personal('club', true), mode: 'classical' },
          { ...personal('ma-choreo', true), mode: 'choreo' },
          personal('mon-kata', false),
        ],
      }),
    };
    const { onCreate, container } = setup();
    const own = await screen.findByRole('option', { name: /^club/ });
    expect(own.textContent).not.toContain('official');
    const values = [...container.querySelectorAll('#new-competition-artistic option')].map(
      o => (o as HTMLOptionElement).value
    );
    expect(values.slice(4)).toEqual([
      'choreo-laser-2026-2027-r2',
      'classical-ffe-v4.1-r2',
      'kata-laser-2026-2027-r2',
      'club',
      'ma-choreo',
    ]);
    const weaponOf = (value: string) => {
      fireEvent.change(screen.getByLabelText('artistic.format'), { target: { value } });
      fireEvent.submit(container.querySelector('form')!);
      return onCreate.mock.calls.slice(-1)[0]![0].weapon;
    };
    // Chorégraphie générique : sabre laser, officielle ou personnalisée (ADR-0088)
    expect(weaponOf('choreo-laser-2026-2027-r2')).toBe(Weapon.LASER);
    expect(weaponOf('kata-laser-2026-2027-r2')).toBe(Weapon.LASER);
    expect(weaponOf('ma-choreo')).toBe(Weapon.LASER);
    onCreate.mockClear();
    expect(weaponOf('club')).toBe(Weapon.CUSTOM);
    expect(onCreate.mock.calls[0][0].weapon).toBe(Weapon.CUSTOM);
    expect(onCreate.mock.calls[0][2]).toEqual({
      artisticProfileId: 'club',
      artisticJury: DEFAULT_JURY,
    });
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  });

  it('format sportif (défaut) : aucun profil transmis', () => {
    const { onCreate, container } = setup();
    fireEvent.submit(container.querySelector('form')!);
    expect(onCreate.mock.calls[0][2]).toBeUndefined();
  });
});
