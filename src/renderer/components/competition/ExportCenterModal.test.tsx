// @vitest-environment jsdom
/**
 * Centre d'export : les feuilles de poule s'impriment par leur boîte (aperçu, impression, PDF),
 * plus d'entrée PDF séparée (docs/adr/0064, #2603).
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { Pool } from '../../../shared/types';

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
