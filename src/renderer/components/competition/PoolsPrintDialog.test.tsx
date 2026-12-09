// @vitest-environment jsdom
/**
 * BPM - Escrime - Impression des feuilles de poule (#2602, #2603, docs/adr/0064) : choix par
 * défaut selon l'avancement, saisie « 1-2;4-5 », enregistrement des seules feuilles sorties.
 * Licensed under GPL-3.0
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Pool } from '../../../shared/types';
import { MatchStatus } from '../../../shared/types';
import {
  poolSheetDocument,
  type PrintOutput,
} from '../../../shared/domain/printing/printFingerprint';
import { indexPrints } from '../../../shared/domain/printing/printStatus';
import type { PrintTracking } from '../../hooks/usePrintTracking';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k),
  }),
}));

// Boîte du document simulée : choix, nom du PDF, sorties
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

import { PoolsPrintDialog } from './PoolsPrintDialog';

const fencer = (id: string) => ({ id, status: 'Q' });
const pool = (n: number, finished = false): Pool =>
  ({
    id: `p${n}`,
    number: n,
    fencers: [fencer(`a${n}`), fencer(`b${n}`)],
    matches: [
      {
        number: 1,
        fencerA: fencer(`a${n}`),
        fencerB: fencer(`b${n}`),
        status: finished ? MatchStatus.FINISHED : MatchStatus.NOT_STARTED,
      },
    ],
    referees: [],
  }) as unknown as Pool;

const tracking = (printed: Pool[] = []): PrintTracking & { record: ReturnType<typeof vi.fn> } => ({
  index: indexPrints(
    printed.map(p => ({ ...poolSheetDocument(p), output: 'print', at: '2026-12-09T08:00:00Z' }))
  ),
  record: vi.fn(async () => undefined),
});

const setup = (pools: Pool[], printTracking = tracking(), initialNumbers?: number[]) => {
  const onClose = vi.fn();
  const buildHtml = vi.fn(async (ps: Pool[]) => ps.map(p => `P${p.number}`).join('|'));
  render(
    <PoolsPrintDialog
      pools={pools}
      printTracking={printTracking}
      initialNumbers={initialNumbers}
      buildHtml={buildHtml}
      fileName={ps => `Poules-${ps.map(p => p.number).join('-')}.pdf`}
      onClose={onClose}
    />
  );
  return { onClose, buildHtml, printTracking };
};
const field = () => screen.getByTestId('pools-print-selection') as HTMLInputElement;

describe('PoolsPrintDialog — choix par défaut', () => {
  it('aucune impression, rien de joué : toutes les poules (champ vide)', async () => {
    setup([pool(1), pool(2), pool(3)]);
    expect(field().value).toBe('');
    await waitFor(() => expect(screen.getByTestId('html')).toHaveTextContent('P1|P2|P3'));
  });

  it('poules terminées écartées : seules les poules à jouer', async () => {
    setup([pool(1, true), pool(2), pool(3)]);
    expect(field().value).toBe('2-3');
    await waitFor(() => expect(screen.getByTestId('html')).toHaveTextContent('P2|P3'));
  });

  it('poules à jour déjà imprimées écartées : nouvelles ou modifiées', () => {
    const ps = [pool(1), pool(2), pool(3), pool(4)];
    setup(ps, tracking([ps[0], ps[1]]));
    expect(field().value).toBe('3-4');
    expect(screen.getByTestId('pools-print-unprinted')).toHaveTextContent('"count":2');
  });

  it('poule demandée depuis sa carte : seule celle-ci', () => {
    setup([pool(1), pool(2)], tracking(), [2]);
    expect(field().value).toBe('2');
  });
});

describe('PoolsPrintDialog — saisie', () => {
  it('« 1;3 » : feuilles et nom du PDF des poules choisies', async () => {
    setup([pool(1), pool(2), pool(3)]);
    fireEvent.change(field(), { target: { value: '1;3' } });
    await waitFor(() => expect(screen.getByTestId('html')).toHaveTextContent('P1|P3'));
    expect(screen.getByTestId('doc')).toHaveAttribute('data-file', 'Poules-1-3.pdf');
  });

  it('poule inexistante : saisie invalide, sortie impossible', () => {
    setup([pool(1), pool(2)]);
    fireEvent.change(field(), { target: { value: '9' } });
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('doc')).toHaveAttribute('data-empty', 'true');
  });

  it('« Toutes » vide le champ', () => {
    setup([pool(1, true), pool(2)]);
    fireEvent.click(screen.getByTestId('pools-print-all'));
    expect(field().value).toBe('');
  });
});

describe('PoolsPrintDialog — enregistrement (docs/adr/0064)', () => {
  it('impression ou PDF : les feuilles sorties, avec leur empreinte', async () => {
    const ps = [pool(1), pool(2), pool(3)];
    for (const [button, output] of [
      ['out-print', 'print'],
      ['out-pdf', 'pdf'],
    ] as const) {
      const { printTracking, onClose } = setup(ps);
      fireEvent.change(field(), { target: { value: '2' } });
      await waitFor(() => expect(screen.getByTestId('html')).toHaveTextContent(/^P2$/));
      fireEvent.click(screen.getByText(button));
      expect(printTracking.record).toHaveBeenCalledWith(output, [poolSheetDocument(ps[1])]);
      expect(onClose).toHaveBeenCalled();
      cleanup();
    }
  });

  it('sélection changée pendant la reconstruction : seules les feuilles affichées sont marquées', async () => {
    const ps = [pool(1), pool(2), pool(3)];
    const printTracking = tracking();
    let release: (h: string) => void = () => {};
    const buildHtml = vi.fn((sel: Pool[]) =>
      sel.length === 3
        ? Promise.resolve('P1|P2|P3')
        : new Promise<string>(resolve => (release = resolve))
    );
    render(
      <PoolsPrintDialog
        pools={ps}
        printTracking={printTracking}
        buildHtml={buildHtml}
        fileName={() => 'x.pdf'}
        onClose={vi.fn()}
      />
    );
    await waitFor(() => expect(screen.getByTestId('html')).toHaveTextContent('P1|P2|P3'));
    fireEvent.change(field(), { target: { value: '2' } });
    fireEvent.click(screen.getByText('out-print'));
    expect(printTracking.record).toHaveBeenCalledWith(
      'print',
      ps.map(p => poolSheetDocument(p))
    );
    release('P2');
  });

  it('piste changée pendant la boîte ouverte : l’empreinte de l’aperçu affiché est enregistrée', async () => {
    const ps = [pool(1)];
    const printTracking = tracking();
    const common = {
      pools: ps,
      printTracking,
      fileName: () => 'x.pdf',
      onClose: vi.fn(),
    };
    const { rerender } = render(
      <PoolsPrintDialog
        {...common}
        buildHtml={async () => 'P1 piste 3'}
        sheetDocument={p => poolSheetDocument(p, 3)}
      />
    );
    await waitFor(() => expect(screen.getByTestId('html')).toHaveTextContent('P1 piste 3'));
    rerender(
      <PoolsPrintDialog
        {...common}
        buildHtml={() => new Promise<string>(() => {})}
        sheetDocument={p => poolSheetDocument(p, 5)}
      />
    );
    fireEvent.click(screen.getByText('out-print'));
    expect(printTracking.record).toHaveBeenCalledWith('print', [poolSheetDocument(ps[0], 3)]);
  });

  it('piste imprimée (saisie distante) : empreinte de la feuille telle qu’elle sort', async () => {
    const ps = [pool(1), pool(2)];
    const printTracking = tracking();
    const sheetDocument = (p: Pool) => poolSheetDocument(p, p.number + 10);
    const buildHtml = vi.fn(async (sel: Pool[]) => sel.map(p => `P${p.number}`).join('|'));
    render(
      <PoolsPrintDialog
        pools={ps}
        printTracking={printTracking}
        buildHtml={buildHtml}
        fileName={() => 'x.pdf'}
        sheetDocument={sheetDocument}
        onClose={vi.fn()}
      />
    );
    fireEvent.change(field(), { target: { value: '2' } });
    await waitFor(() => expect(buildHtml).toHaveBeenLastCalledWith([ps[1]]));
    await act(async () => {});
    fireEvent.click(screen.getByText('out-print'));
    expect(printTracking.record).toHaveBeenCalledWith('print', [poolSheetDocument(ps[1], 12)]);
    expect(poolSheetDocument(ps[1], 12)).not.toEqual(poolSheetDocument(ps[1]));
  });

  it('fermée sans sortie : rien enregistré', () => {
    const { printTracking, onClose } = setup([pool(1)]);
    fireEvent.click(screen.getByText('cancel'));
    expect(printTracking.record).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
