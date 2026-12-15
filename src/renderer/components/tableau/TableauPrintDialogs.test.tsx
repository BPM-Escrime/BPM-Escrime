// @vitest-environment jsdom
/**
 * BPM - Escrime - Boîtes d'impression du tableau (#2602, #2603, docs/adr/0064) : l'aperçu suit
 * les choix (tours, format de l'arbre) ; seules les feuilles sorties sont rendues à l'écran.
 * Licensed under GPL-3.0
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Fencer } from '../../../shared/types';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import type { PrintOutput } from '../../../shared/domain/printing/printFingerprint';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k),
  }),
}));

vi.mock('../print/DocumentPrintDialog', () => ({
  default: (props: {
    html: string | null;
    options?: React.ReactNode;
    pdfFileName: string;
    empty?: boolean;
    onClose: (o?: PrintOutput) => void;
  }) => (
    <div data-testid="doc" data-file={props.pdfFileName} data-empty={!!props.empty}>
      {props.options}
      <pre data-testid="html">{props.html}</pre>
      <button onClick={() => props.onClose('print')}>out-print</button>
      <button onClick={() => props.onClose('pdf')}>out-pdf</button>
      <button onClick={() => props.onClose()}>cancel</button>
    </div>
  ),
}));

vi.mock('./tableauDialogState', () => ({
  loadDESignatures: vi.fn(async () => ({})),
  loadDECards: vi.fn(async () => ({})),
}));

vi.mock('../../../shared/utils/pdfExport', () => ({
  generateTableauHTML: (
    ms: Array<TableauMatch & { announcedStart?: string | null }>,
    perPage: number
  ) =>
    `${ms.map(m => m.id + (m.announcedStart ? `@${m.announcedStart}` : '')).join('|')} /${perPage}`,
  buildTableauStripQrs: async () => ({}),
}));

import TableauTreePrintDialog from './TableauTreePrintDialog';
import TableauSheetsPrintDialog, {
  type TableauSheetsPrintDialogProps,
} from './TableauSheetsPrintDialog';

const f = (id: string) => ({ id, lastName: id, firstName: '' }) as unknown as Fencer;
const match = (id: string, round: number, position: number): TableauMatch => ({
  id,
  round,
  position,
  fencerA: f(`${id}a`),
  fencerB: f(`${id}b`),
  scoreA: null,
  scoreB: null,
  winner: null,
  isBye: false,
});

describe('TableauTreePrintDialog', () => {
  const setup = (paper: 'a4' | 'a3' = 'a4') => {
    const onPrinted = vi.fn();
    const onClose = vi.fn();
    const onPaperChange = vi.fn();
    const buildHtml = vi.fn(async (p: string) => `arbre ${p}`);
    const r = render(
      <TableauTreePrintDialog
        paper={paper}
        onPaperChange={onPaperChange}
        buildHtml={buildHtml}
        fileName="Arbre_Tableau-de-8_Open.pdf"
        onPrinted={onPrinted}
        onClose={onClose}
      />
    );
    return { ...r, onPrinted, onClose, onPaperChange, buildHtml };
  };

  it('aperçu au format choisi ; A3 demandé puis rendu', async () => {
    const { onPaperChange, rerender, onPrinted, onClose, buildHtml } = setup();
    await waitFor(() => expect(screen.getByTestId('html')).toHaveTextContent('arbre a4'));
    fireEvent.click(screen.getByTestId('tableau-tree-paper-a3'));
    expect(onPaperChange).toHaveBeenCalledWith('a3');
    rerender(
      <TableauTreePrintDialog
        paper="a3"
        onPaperChange={onPaperChange}
        buildHtml={buildHtml}
        fileName="Arbre_Tableau-de-8_Open.pdf"
        onPrinted={onPrinted}
        onClose={onClose}
      />
    );
    await waitFor(() => expect(screen.getByTestId('html')).toHaveTextContent('arbre a3'));
    expect(screen.getByTestId('doc')).toHaveAttribute('data-file', 'Arbre_Tableau-de-8_Open.pdf');
  });

  it('sortie : rendue ; fermée sans sortie : rien', async () => {
    const a = setup();
    await waitFor(() => expect(screen.getByTestId('html')).toHaveTextContent('arbre a4'));
    fireEvent.click(screen.getByText('out-pdf'));
    expect(a.onPrinted).toHaveBeenCalledWith('pdf', undefined);
    expect(a.onClose).toHaveBeenCalled();
    a.unmount();
    const b = setup();
    fireEvent.click(screen.getByText('cancel'));
    expect(b.onPrinted).not.toHaveBeenCalled();
    expect(b.onClose).toHaveBeenCalled();
  });
});

describe('TableauTreePrintDialog — arbre changé pendant la boîte ouverte', () => {
  it('enregistre l’arbre de l’aperçu affiché, pas le plus récent', async () => {
    const onPrinted = vi.fn();
    const docA = { kind: 'tableauTree' as const, key: 'main', fingerprint: 'a' };
    const docB = { kind: 'tableauTree' as const, key: 'main', fingerprint: 'b' };
    const props = {
      paper: 'a4' as const,
      onPaperChange: vi.fn(),
      fileName: 'Arbre.pdf',
      onPrinted,
      onClose: vi.fn(),
    };
    const { rerender } = render(
      <TableauTreePrintDialog {...props} document={docA} buildHtml={async () => 'arbre A'} />
    );
    await waitFor(() => expect(screen.getByTestId('html')).toHaveTextContent('arbre A'));
    // Score arrivé : nouvel arbre en cours de construction, l'aperçu montre encore l'ancien
    rerender(
      <TableauTreePrintDialog {...props} document={docB} buildHtml={() => new Promise(() => {})} />
    );
    fireEvent.click(screen.getByText('out-print'));
    expect(onPrinted).toHaveBeenCalledWith('print', docA);
  });
});

describe('TableauSheetsPrintDialog', () => {
  const q = [match('q1', 8, 1), match('q2', 8, 2)];
  const d = [match('d1', 4, 1)];
  const props = (
    over: Partial<TableauSheetsPrintDialogProps> = {}
  ): TableauSheetsPrintDialogProps => ({
    matches: [...q, ...d],
    consolationBrackets: [],
    printableMatches: [...q, ...d],
    placementGroups: [],
    printPendingOnly: false,
    matchCodes: new Map(),
    tableauSize: 8,
    matchesPerPage: 2,
    setMatchesPerPage: vi.fn(),
    stripPageBreak: false,
    setStripPageBreak: vi.fn(),
    selectedRounds: new Set([8]),
    setSelectedRounds: vi.fn(),
    selectedPlacementRounds: new Set(),
    setSelectedPlacementRounds: vi.fn(),
    fileName: rounds => `Feuilles_${[...rounds].join('-')}.pdf`,
    onPrinted: vi.fn(),
    onClose: vi.fn(),
    ...over,
  });

  it('aperçu des tours choisis ; changement de tour : aperçu refait', async () => {
    const p = props();
    const { rerender } = render(<TableauSheetsPrintDialog {...p} />);
    await waitFor(() => expect(screen.getByTestId('html')).toHaveTextContent('q1|q2 /2'));
    rerender(<TableauSheetsPrintDialog {...p} selectedRounds={new Set([4])} />);
    await waitFor(() => expect(screen.getByTestId('html')).toHaveTextContent('d1 /2'));
    expect(screen.getByTestId('doc')).toHaveAttribute('data-file', 'Feuilles_4.pdf');
  });

  // Heure annoncée du tour par le plan publié (docs/adr/0079 §9) : portée par chaque feuille
  it('heure annoncée du tour transmise à la feuille de chaque match ; sans version : rien', async () => {
    const withTime = props({
      announcedStartOf: m => (m.round === 8 ? '2026-12-15T09:00:00Z' : null),
    });
    const { rerender } = render(<TableauSheetsPrintDialog {...withTime} />);
    await waitFor(() =>
      expect(screen.getByTestId('html')).toHaveTextContent(
        'q1@2026-12-15T09:00:00Z|q2@2026-12-15T09:00:00Z /2'
      )
    );
    rerender(<TableauSheetsPrintDialog {...props({ announcedStartOf: () => null })} />);
    await waitFor(() => expect(screen.getByTestId('html')).toHaveTextContent('q1|q2 /2'));
  });

  it('« seulement les nouvelles » : feuilles déjà imprimées retirées de l’aperçu et du rendu', async () => {
    const p = props({
      printState: {
        onlyUnprinted: true,
        setOnlyUnprinted: vi.fn(),
        isPrinted: m => m.id === 'q1',
        roundStatus: () => null,
        placementStatus: () => null,
        placementPrintedCount: () => 0,
      },
    });
    render(<TableauSheetsPrintDialog {...p} />);
    await waitFor(() => expect(screen.getByTestId('html')).toHaveTextContent('q2 /2'));
    fireEvent.click(screen.getByText('out-print'));
    expect(p.onPrinted).toHaveBeenCalledWith('print', [expect.objectContaining({ id: 'q2' })]);
  });

  it('tour changé, aperçu pas encore refait : les feuilles affichées sont rendues', async () => {
    const p = props();
    const { rerender } = render(<TableauSheetsPrintDialog {...p} />);
    await waitFor(() => expect(screen.getByTestId('html')).toHaveTextContent('q1|q2 /2'));
    rerender(<TableauSheetsPrintDialog {...p} selectedRounds={new Set([4])} />);
    fireEvent.click(screen.getByText('out-print'));
    expect(p.onPrinted).toHaveBeenCalledWith('print', [
      expect.objectContaining({ id: 'q1' }),
      expect.objectContaining({ id: 'q2' }),
    ]);
  });

  it('fermée sans sortie : rien rendu', () => {
    const p = props();
    render(<TableauSheetsPrintDialog {...p} />);
    fireEvent.click(screen.getByText('cancel'));
    expect(p.onPrinted).not.toHaveBeenCalled();
    expect(p.onClose).toHaveBeenCalled();
  });

  it('aucun tour choisi : sortie impossible', () => {
    render(<TableauSheetsPrintDialog {...props({ selectedRounds: new Set() })} />);
    expect(screen.getByTestId('doc')).toHaveAttribute('data-empty', 'true');
  });
});
