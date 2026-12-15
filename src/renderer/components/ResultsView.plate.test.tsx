// @vitest-environment jsdom
/**
 * Résultats : le podium de la consolante s'affiche sous le classement officiel, qui l'ignore, et
 * son PDF imprime ses propres lignes (docs/adr/0078, « Écran, PDF, MCP »).
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Competition, Fencer, PoolRanking } from '../../shared/types';
import { FencerStatus } from '../../shared/types';
import type { FinalResult } from '../../shared/domain/tableau/tableauTypes';

const { rankingPdf } = vi.hoisted(() => ({
  rankingPdf: vi.fn(async (..._args: unknown[]) => undefined),
}));
vi.mock('../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('../api/BpmClientContext', () => ({ useBpmClient: () => ({ call: vi.fn() }) }));
vi.mock('./Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../features/pdfTemplates/hooks/usePdfTemplateStore', () => ({
  usePdfTemplateStore: (sel: (s: unknown) => unknown) => sel({ templates: {} }),
}));
vi.mock('../../shared/utils/pdfExport', () => ({
  exportResultsToPDF: rankingPdf,
  exportFullCompetitionPDF: vi.fn(),
}));
vi.mock('./results/resultsExportData', () => ({
  loadExportFencers: async () => [],
  loadExportState: async () => ({ pools: [], tableauMatches: [] }),
  loadExportPoolSignatures: async () => ({}),
  loadExportTableauSignatures: async () => ({}),
}));

import ResultsView from './ResultsView';

const fencer = (id: string): Fencer =>
  ({ id, lastName: id, firstName: id, club: '', status: FencerStatus.CHECKED_IN }) as Fencer;
const [A, B, P, Q] = ['OFFA', 'OFFB', 'PLATEP', 'PLATEQ'].map(fencer);
const official = [A, B].map((f, i) => ({ fencer: f, rank: i + 1 }) as PoolRanking);
const plateRanking: FinalResult[] = [
  { rank: 1, fencer: P, eliminatedAt: 'Consolante' },
  { rank: 2, fencer: Q, eliminatedAt: 'Consolante' },
];

const view = (extra: Partial<React.ComponentProps<typeof ResultsView>> = {}) =>
  render(
    <ResultsView
      competition={{ id: 'c', title: 'Épreuve' } as Competition}
      poolRanking={official}
      finalResults={[]}
      fencers={[A, B, P, Q]}
      pools={[]}
      tableauMatches={[]}
      consolationBrackets={[]}
      isLaserSabre={false}
      {...extra}
    />
  );

describe('ResultsView : consolante (ADR-0078)', () => {
  it('panneau « plate-ranking » sous le classement officiel, qui ignore la consolante', () => {
    view({ plateRanking });
    const panel = screen.getByTestId('plate-ranking');
    expect(panel).toHaveTextContent('PLATEP');
    expect(panel).toHaveTextContent('PLATEQ');
    // Sous le classement officiel : le panneau suit le tableau des résultats dans le document
    const table = screen.getAllByRole('table').find(t => !panel.contains(t))!;
    expect(table.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Le classement officiel ne contient pas les tireurs de la consolante
    expect(table).toHaveTextContent('OFFA');
    expect(table).not.toHaveTextContent('PLATEP');
    expect(table).not.toHaveTextContent('PLATEQ');
  });

  it('sans plateRanking : pas de panneau', () => {
    view();
    expect(screen.queryByTestId('plate-ranking')).toBeNull();
  });

  it('PDF du classement officiel : sans les lignes de la consolante', async () => {
    rankingPdf.mockClear();
    view({ plateRanking });
    fireEvent.click(screen.getByRole('button', { name: /menu\.export/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'results.export_pdf_ranking' }));
    await waitFor(() => expect(rankingPdf).toHaveBeenCalledOnce());
    const [rows] = rankingPdf.mock.calls[0] as [Array<{ fencer: Fencer }>, ...unknown[]];
    expect(rows.map(r => r.fencer.id)).toEqual(['OFFA', 'OFFB']);
  });

  it('PDF « Consolante » : exportResultsToPDF reçoit les lignes de la consolante', async () => {
    rankingPdf.mockClear();
    view({ plateRanking });
    fireEvent.click(screen.getByTestId('plate-ranking-pdf'));
    await waitFor(() => expect(rankingPdf).toHaveBeenCalledOnce());
    const [rows, title, , , name] = rankingPdf.mock.calls[0] as [
      FinalResult[],
      string,
      ...unknown[],
    ];
    expect(rows).toBe(plateRanking);
    expect(title).toContain('plate.ranking_title');
    expect(title).toContain('Épreuve');
    expect(name).toBe('Épreuve plate.title');
  });
});
