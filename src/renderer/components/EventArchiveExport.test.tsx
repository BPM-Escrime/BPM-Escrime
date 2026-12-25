// @vitest-environment jsdom
/** Export d'un événement (#2707, docs/adr/0116) */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { EventArchiveExport } from './EventArchiveExport';

vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));
const eventFile = vi.fn();
const saveFile = vi.fn();
vi.mock('../api/filesApi', () => ({
  DATA_FILE_FILTERS: { bpm: [] },
  useFilesApi: () => ({ eventFile }),
  saveDataFile: (_p: unknown, file: unknown) => saveFile(file),
}));
vi.mock('../platform/PlatformContext', () => ({ usePlatform: () => ({}) }));

beforeEach(() => {
  eventFile.mockReset().mockResolvedValue({ fileName: 'x.bpm', content: '' });
  saveFile.mockReset().mockResolvedValue(true);
});

const days = [
  { id: 'd1', name: 'Samedi', date: '2026-12-12' },
  { id: 'd2', name: 'Dimanche', date: '2026-12-13' },
];

describe('EventArchiveExport', () => {
  it('journée affichée cochée ; les journées cochées et le mot de passe sont envoyés', async () => {
    render(<EventArchiveExport days={days} dayId="d1" />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Dimanche/ }));
    fireEvent.change(screen.getByLabelText(/Mot de passe/), { target: { value: 'motdepasse' } });
    fireEvent.click(screen.getByRole('button', { name: 'Exporter le fichier' }));
    await waitFor(() => expect(screen.getByText('Fichier enregistré')).toBeInTheDocument());
    expect(eventFile).toHaveBeenCalledWith(['d1', 'd2'], 'motdepasse');
  });

  it('aucune journée cochée : bouton inactif', () => {
    render(<EventArchiveExport days={days} dayId="d1" />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Samedi/ }));
    expect(screen.getByRole('button', { name: 'Exporter le fichier' })).toBeDisabled();
  });
});
