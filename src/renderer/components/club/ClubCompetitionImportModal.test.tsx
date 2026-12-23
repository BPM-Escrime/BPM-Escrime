// @vitest-environment jsdom
/**
 * Tests de composant - Mode Club, import d'une compétition (docs/adr/0100) : mot de passe,
 * correspondances, notification, liste des imports, pondération, palmarès, filtre d'origine.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));

const openDataFile = vi.fn();
const competitionPreview = vi.fn();
const importCompetition = vi.fn();
vi.mock('../../api/filesApi', async importOriginal => ({
  ...(await importOriginal<typeof import('../../api/filesApi')>()),
  openDataFile: (...a: unknown[]) => openDataFile(...a),
  useFilesApi: () => ({ club: { competitionPreview, importCompetition } }),
}));
const showToast = vi.fn();
vi.mock('../Toast', () => ({ useToast: () => ({ showToast }) }));
const confirm = vi.fn().mockResolvedValue(true);
vi.mock('../ConfirmDialog', () => ({ useConfirm: () => ({ confirm }) }));

import { ApiError } from '../../../shared/api/client';
import { ClubCompetitionImportModal } from './ClubCompetitionImportModal';
import { ClubStatsPanel } from './ClubStatsPanel';
import { clubElectron } from '../../testUtils/clubBridge';

const member = (id: string, lastName: string) => ({
  id,
  firstName: 'X',
  lastName,
  weapons: [],
  active: true,
  cardCode: 'A1B2C3D4E5',
  createdAt: '',
  updatedAt: '',
});
const fencer = (key: string, name: string, status: string, extra = {}) => ({
  key,
  name,
  firstName: 'Z',
  lastName: name,
  status,
  ...extra,
});
const preview = (fencers: unknown[]) => ({
  alreadyImported: false,
  competitions: [
    {
      ref: 'e1',
      title: 'Open de Noël',
      date: '2026-12-06',
      category: 'SENIOR',
      isTeamEvent: false,
      alreadyImported: false,
      bouts: 2,
      duplicates: 0,
      skipped: { bye: 0, not_finished: 0, no_score: 0, forfeit: 0, no_member: 0 },
      fencers,
    },
  ],
});
const imp = {
  id: 'i1',
  clubId: 'c1',
  fileName: 'noel.bpm',
  fileHash: 'h',
  importedAt: '2026-12-07T10:00:00Z',
  competitions: [{ ref: 'e1', title: 'Open', date: '2026-12-06' }],
  bouts: 2,
  members: 1,
  skipped: 0,
  results: [
    {
      id: 'r1',
      clubId: 'c1',
      importId: 'i1',
      memberId: 'a',
      competitionRef: 'e1',
      title: 'Open de Noël',
      date: '2026-12-06',
      category: 'SENIOR',
      rank: 2,
      participants: 12,
    },
  ],
};

let api: Record<string, ReturnType<typeof vi.fn>>;
beforeEach(() => {
  vi.clearAllMocks();
  openDataFile.mockResolvedValue({ name: 'noel.bpm', content: 'QQ==' });
  importCompetition.mockResolvedValue({
    import: { ...imp, bouts: 2, members: 1 },
    duplicates: 0,
    alreadyImported: false,
  });
  api = {
    listCompetitionImports: vi.fn().mockResolvedValue([imp]),
    deleteCompetitionImport: vi.fn().mockResolvedValue({ deleted: true }),
    getClub: vi.fn().mockResolvedValue({ id: 'c1', name: 'Club' }),
    updateClub: vi.fn().mockResolvedValue({ id: 'c1' }),
    listSessions: vi.fn().mockResolvedValue([]),
    listMembers: vi.fn().mockResolvedValue([member('a', 'ALPHA')]),
    getLeaderboard: vi.fn().mockResolvedValue([]),
    getMemberFeedback: vi.fn().mockResolvedValue([]),
    getMemberReport: vi.fn().mockResolvedValue({
      stats: {
        memberId: 'a',
        bouts: 1,
        victories: 1,
        defeats: 0,
        draws: 0,
        winRate: 1,
        touchesScored: 5,
        touchesReceived: 3,
        indice: 2,
        sessions: 0,
      },
      headToHead: [
        {
          opponentId: 'ext:zoe|club b',
          opponentName: 'Zoé Autre',
          bouts: 1,
          victories: 1,
          defeats: 0,
          draws: 0,
          touchesScored: 5,
          touchesReceived: 3,
        },
      ],
      progression: [],
    }),
  };
  (window as unknown as { electronAPI: unknown }).electronAPI = clubElectron(api);
});

const modal = () =>
  render(
    <ClubCompetitionImportModal
      clubId="c1"
      members={[member('a', 'ALPHA') as never]}
      onClose={() => undefined}
      onChanged={() => undefined}
    />
  );

describe('ClubCompetitionImportModal', () => {
  it('archive chiffrée : mot de passe demandé, puis aperçu', async () => {
    competitionPreview
      .mockRejectedValueOnce(new ApiError('password_required', 'mot de passe'))
      .mockResolvedValueOnce(preview([fencer('k1', 'Zoe', 'unknown')]));
    modal();
    fireEvent.click(screen.getByRole('button', { name: 'Choisir un fichier .bpm' }));
    const input = await screen.findByLabelText(/./, { selector: 'input[type="password"]' });
    // L'effet d'ouverture vide le champ puis donne le focus : attendre avant de saisir
    await waitFor(() => expect(input).toHaveFocus());
    fireEvent.change(input, { target: { value: 'secret' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() =>
      expect(competitionPreview).toHaveBeenLastCalledWith('c1', 'QQ==', { password: 'secret' })
    );
    expect(await screen.findByText('Open de Noël')).toBeInTheDocument();
  });

  it('cas ambigu : import bloqué tant que le choix n’est pas fait ; choix envoyé, notification', async () => {
    competitionPreview.mockResolvedValue(
      preview([fencer('k1', 'Alpha', 'ambiguous', { candidateIds: ['a'] })])
    );
    modal();
    fireEvent.click(screen.getByRole('button', { name: 'Choisir un fichier .bpm' }));
    const importBtn = await screen.findByRole('button', { name: /Importer\ \(/ });
    // Pendant la lecture (loading) le bouton n'a pas de raison : attendre la fin
    await waitFor(() => expect(importBtn).toHaveAttribute('aria-disabled', 'true'));
    fireEvent.click(importBtn);
    expect(importCompetition).not.toHaveBeenCalled();
    const select = screen.getByLabelText(/Membre\ associé\ à/);
    fireEvent.change(select, { target: { value: 'a' } });
    await waitFor(() => expect(importBtn).not.toHaveAttribute('aria-disabled', 'true'));
    fireEvent.click(importBtn);
    await waitFor(() => expect(importCompetition).toHaveBeenCalled());
    expect(importCompetition.mock.calls[0][0]).toMatchObject({
      clubId: 'c1',
      competitions: ['e1'],
      mappings: { k1: 'a' },
      newMembers: [],
    });
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(expect.stringContaining(''), 'success')
    );
  });

  it('« créer un membre » : le membre part avec l’import', async () => {
    competitionPreview.mockResolvedValue(preview([fencer('k1', 'Nouveau', 'unknown')]));
    modal();
    fireEvent.click(screen.getByRole('button', { name: 'Choisir un fichier .bpm' }));
    await screen.findByText('Open de Noël');
    fireEvent.click(screen.getByLabelText('Seulement les tireurs à décider'));
    fireEvent.change(await screen.findByLabelText(/Membre\ associé\ à/), {
      target: { value: '__create__' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Importer\ \(/ }));
    await waitFor(() => expect(importCompetition).toHaveBeenCalled());
    expect(importCompetition.mock.calls[0][0].newMembers).toEqual([
      { key: 'k1', firstName: 'Z', lastName: 'Nouveau' },
    ]);
  });

  it('liste des imports : annulation après confirmation', async () => {
    modal();
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler cet import' }));
    await waitFor(() => expect(api.deleteCompetitionImport).toHaveBeenCalledWith('i1'));
  });

  it('pondération : activer enregistre le coefficient du club', async () => {
    modal();
    fireEvent.click(await screen.findByLabelText('Pondérer les compétitions'));
    await waitFor(() =>
      expect(api.updateClub).toHaveBeenCalledWith('c1', { competitionWeight: 1 })
    );
  });
});

describe('ClubStatsPanel : compétitions importées', () => {
  it('filtre d’origine, palmarès et adversaire hors club sur la fiche', async () => {
    render(<ClubStatsPanel clubId="c1" />);
    fireEvent.change(await screen.findByLabelText('Origine des combats'), {
      target: { value: 'competition' },
    });
    await waitFor(() =>
      expect(api.getLeaderboard).toHaveBeenLastCalledWith(
        expect.objectContaining({ source: 'competition', clubId: 'c1' })
      )
    );
  });

  it('fiche membre : palmarès et nom de l’adversaire hors club', async () => {
    api.getLeaderboard.mockResolvedValue([
      {
        memberId: 'a',
        bouts: 1,
        victories: 1,
        defeats: 0,
        draws: 0,
        winRate: 1,
        touchesScored: 5,
        touchesReceived: 3,
        indice: 2,
        sessions: 0,
      },
    ]);
    render(<ClubStatsPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('ALPHA'));
    expect(await screen.findByRole('heading', { name: 'Palmarès' })).toBeInTheDocument();
    expect(screen.getByText('2 / 12')).toBeInTheDocument();
    expect(await screen.findByText('Zoé Autre')).toBeInTheDocument();
    // Arme consultée (#2522) : le palmarès ne garde que les épreuves de cette arme
    fireEvent.change(screen.getByLabelText('Arme'), { target: { value: 'E' } });
    await waitFor(() => expect(screen.queryByText('2 / 12')).toBeNull());
  });
});

describe('chargement différé de la fenêtre d’import (ADR-0100)', () => {
  it('le panneau ne l’importe pas statiquement', async () => {
    const fs = await import('fs');
    const src = fs.readFileSync(require('path').join(__dirname, 'ClubStatsPanel.tsx'), 'utf8');
    expect(src).toMatch(/React\.lazy\(/);
    expect(src).not.toMatch(/^import .*ClubCompetitionImportModal/m);
  });
});
