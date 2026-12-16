// @vitest-environment jsdom
/**
 * Centre d'export : les feuilles de poule s'impriment par leur boîte (aperçu, impression, PDF),
 * plus d'entrée PDF séparée (docs/adr/0064, #2603).
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Fencer, Pool, PoolRanking } from '../../../shared/types';
import type { FinalRankingEntry } from '../../../shared/domain/ranking/finalRanking';
import type { FinalResult } from '../../../shared/domain/tableau/tableauTypes';
import { BpmClientProvider } from '../../api/BpmClientContext';
import type { BpmClient } from '../../../shared/api/client';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

import ExportCenterModal from './ExportCenterModal';

describe('centre d’export : poules (docs/adr/0064)', () => {
  it('un seul bouton « Imprimer » ouvre la boîte des feuilles ; aucune entrée PDF', () => {
    const printPoolsPDF = vi.fn();
    render(
      <ExportCenterModal
        fencers={[]}
        pools={[{ id: 'p1', number: 1 } as Pool]}
        overallRanking={[]}
        finalResults={[]}
        resultsRanking={[]}
        tableauMatchesCount={0}
        isLaserSabre={false}
        onClose={vi.fn()}
        exportFencersList={vi.fn()}
        printPoolsPDF={printPoolsPDF}
        exportRanking={vi.fn()}
        exportRankingExcelCSV={vi.fn()}
        exportResults={vi.fn()}
        exportResultsHTML={vi.fn()}
        exportResultsXML={vi.fn()}
        exportDetailedStats={vi.fn()}
        onGoToTableau={vi.fn()}
        onGoToResults={vi.fn()}
      />
    );
    const section = screen.getByText('exportCenter.pools').parentElement as HTMLElement;
    const buttons = within(section).getAllByRole('button');
    expect(buttons.map(b => b.textContent)).toEqual(['exportCenter.print']);
    fireEvent.click(buttons[0]);
    expect(printPoolsPDF).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('exportCenter.export_pdf')).toBeNull();
  });
});

/** Client d'API minimal : état de la connexion au poste serveur */
const clientWith = (status: 'disconnected' | 'connected') =>
  ({
    query: vi.fn(async () => ({ status })),
    subscribe: vi.fn(() => () => undefined),
  }) as unknown as BpmClient;

const renderResults = (status: 'disconnected' | 'connected', onExportCompetition?: () => void) => {
  const exportResultsXML = vi.fn();
  render(
    <BpmClientProvider client={clientWith(status)}>
      <ExportCenterModal
        fencers={[]}
        pools={[]}
        overallRanking={[]}
        finalResults={[{ rank: 1 } as unknown as FinalResult]}
        resultsRanking={[]}
        tableauMatchesCount={0}
        isLaserSabre={false}
        onClose={vi.fn()}
        exportFencersList={vi.fn()}
        printPoolsPDF={vi.fn()}
        exportRanking={vi.fn()}
        exportRankingExcelCSV={vi.fn()}
        exportResults={vi.fn()}
        exportResultsHTML={vi.fn()}
        exportResultsXML={exportResultsXML}
        exportDetailedStats={vi.fn()}
        onGoToTableau={vi.fn()}
        onGoToResults={vi.fn()}
        onExportCompetition={onExportCompetition}
      />
    </BpmClientProvider>
  );
  return exportResultsXML;
};

describe('centre d’export : poste client (#2721)', () => {
  it('poste seul : GREG publie, formulaire FTP présent', async () => {
    const exportResultsXML = renderResults('disconnected');
    const greg = screen.getByText('exportCenter.publish_greg').closest('button') as HTMLElement;
    // État de connexion pas encore connu : inactif, rien ne part de la base locale
    expect(greg).toHaveAttribute('aria-disabled', 'true');
    await waitFor(() => expect(greg).not.toHaveAttribute('aria-disabled'));
    expect(screen.getByText('exportCenter.ftp_publish')).toBeInTheDocument();
    fireEvent.click(greg);
    expect(exportResultsXML).toHaveBeenCalledWith('greg');
    expect(screen.queryByText('client.publish_on_server')).toBeNull();
  });

  it('XML (FIE) : fichier au profil fie (docs/adr/0076)', async () => {
    const exportResultsXML = renderResults('disconnected');
    fireEvent.click(screen.getByText('results.export_xml_fie'));
    expect(exportResultsXML).toHaveBeenCalledWith('file', 'fie');
    await waitFor(() => expect(screen.getByText('exportCenter.ftp_publish')).toBeInTheDocument());
  });

  it('poste client : GREG inactif avec sa raison, pas de formulaire FTP', async () => {
    const exportResultsXML = renderResults('connected');
    const greg = screen.getByText('exportCenter.publish_greg').closest('button') as HTMLElement;
    await waitFor(() => expect(greg).toHaveAttribute('aria-disabled', 'true'));
    fireEvent.click(greg);
    expect(exportResultsXML).not.toHaveBeenCalled();
    expect(screen.getAllByText('client.publish_on_server').length).toBeGreaterThan(0);
    expect(screen.queryByText('exportCenter.ftp_publish')).toBeNull();
  });
});

describe('centre d’export : .bpm de l’épreuve sur un poste client (#2725)', () => {
  const bpmButton = () =>
    screen.getByText('competition.save_progress_bpm').closest('button') as HTMLElement;

  it('poste seul : .bpm enregistré', async () => {
    const save = vi.fn();
    renderResults('disconnected', save);
    await waitFor(() => expect(bpmButton()).not.toHaveAttribute('aria-disabled'));
    fireEvent.click(bpmButton());
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('poste client : .bpm inactif, réservé au poste serveur', async () => {
    const save = vi.fn();
    renderResults('connected', save);
    await waitFor(() => expect(bpmButton()).toHaveAttribute('aria-disabled', 'true'));
    fireEvent.click(bpmButton());
    expect(save).not.toHaveBeenCalled();
    expect(screen.getAllByText('client.server_only').length).toBeGreaterThan(0);
  });
});

describe('centre d’export : résultats finaux sur le classement final complet (docs/adr/0043 F4d, #2823)', () => {
  it('CSV, JSON et HTML reçoivent le classement final complet, pas les seuls résultats du tableau', () => {
    const f = (id: string) => ({ id, lastName: id }) as Fencer;
    const tableau = [{ rank: 1, fencer: f('a') } as unknown as FinalResult];
    const full: FinalRankingEntry[] = [
      { rank: 1, fencer: f('a') },
      { rank: 2, fencer: f('b'), eliminatedAt: 'Poules' },
    ];
    const pools = [{ fencer: f('a'), rank: 1 }] as unknown as PoolRanking[];
    const exportResults = vi.fn();
    const exportResultsHTML = vi.fn();
    render(
      <ExportCenterModal
        fencers={[]}
        pools={[]}
        overallRanking={pools}
        finalResults={tableau}
        resultsRanking={full}
        tableauMatchesCount={0}
        isLaserSabre={false}
        onClose={vi.fn()}
        exportFencersList={vi.fn()}
        printPoolsPDF={vi.fn()}
        exportRanking={vi.fn()}
        exportRankingExcelCSV={vi.fn()}
        exportResults={exportResults}
        exportResultsHTML={exportResultsHTML}
        exportResultsXML={vi.fn()}
        exportDetailedStats={vi.fn()}
        onGoToTableau={vi.fn()}
        onGoToResults={vi.fn()}
      />
    );
    const section = screen.getByText('exportCenter.final_results').parentElement as HTMLElement;
    fireEvent.click(within(section).getByText('CSV'));
    fireEvent.click(within(section).getByText('JSON'));
    fireEvent.click(within(section).getByText('HTML'));
    expect(exportResults).toHaveBeenNthCalledWith(1, full, 'csv');
    expect(exportResults).toHaveBeenNthCalledWith(2, full, 'json');
    // Classement des poules : celui du tour, inchangé (docs/adr/0083)
    expect(exportResultsHTML).toHaveBeenCalledWith(pools, full);
  });
});
