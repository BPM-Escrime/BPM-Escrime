// @vitest-environment jsdom
/**
 * BPM - Escrime - Boîte d'impression d'un document (#2603, docs/adr/0064) : la sortie faite
 * (impression ou PDF) est rendue à l'écran ; une boîte fermée sans sortie ne rend rien.
 * Licensed under GPL-3.0
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PlatformProvider } from '../../platform/PlatformContext';
import { fakePlatform } from '../../../shared/platform/testing';
import type { PrintDialogResult } from './PrintDialog';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

// Boîte intégrée simulée : expose ses props et ses issues
vi.mock('./PrintDialog', () => ({
  default: (props: {
    html: string;
    title?: React.ReactNode;
    pdfTitle?: string;
    outputDisabled?: boolean;
    documentOptions?: React.ReactNode;
    onDone: (r: PrintDialogResult) => void;
  }) => (
    <div
      data-testid="print-dialog"
      data-pdf={props.pdfTitle}
      data-disabled={!!props.outputDisabled}
    >
      <span>{props.title}</span>
      {props.documentOptions}
      <pre>{props.html}</pre>
      <button onClick={() => props.onDone({ success: true, output: 'print' })}>out-print</button>
      <button onClick={() => props.onDone({ success: true, output: 'pdf' })}>out-pdf</button>
      <button onClick={() => props.onDone({ success: true, canceled: true })}>cancel</button>
    </div>
  ),
}));

import DocumentPrintDialog from './DocumentPrintDialog';

const renderDialog = (desktop: boolean, onClose = vi.fn(), html: string | null = '<p>doc</p>') => {
  const platform = fakePlatform({ desktop });
  render(
    <PlatformProvider platform={platform}>
      <DocumentPrintDialog
        title="Imprimer les feuilles de poule"
        html={html}
        options={<label>Poules</label>}
        pdfFileName="Poules_Tour-1_Open.pdf"
        onClose={onClose}
      />
    </PlatformProvider>
  );
  return { onClose, platform };
};

describe('DocumentPrintDialog — bureau', () => {
  it('boîte intégrée avec les choix du document ; nom du PDF sans extension', async () => {
    renderDialog(true);
    const dialog = await screen.findByTestId('print-dialog');
    expect(dialog).toHaveAttribute('data-pdf', 'Poules_Tour-1_Open');
    expect(screen.getByText('Poules')).toBeInTheDocument();
    expect(screen.getByText('<p>doc</p>')).toBeInTheDocument();
  });

  it('sortie rendue : impression ou PDF ; annulation : rien', async () => {
    for (const [button, expected] of [
      ['out-print', 'print'],
      ['out-pdf', 'pdf'],
      ['cancel', undefined],
    ] as const) {
      const { onClose } = renderDialog(true);
      fireEvent.click(await screen.findByText(button));
      expect(onClose).toHaveBeenCalledWith(expected);
      cleanup();
    }
  });

  it('HTML en construction : rien d’affiché', () => {
    renderDialog(true, vi.fn(), null);
    expect(screen.queryByTestId('print-dialog')).not.toBeInTheDocument();
  });
});

describe('DocumentPrintDialog — navigateur', () => {
  it('mêmes choix, puis la boîte du navigateur : impression rendue', async () => {
    const { onClose, platform } = renderDialog(false);
    expect(screen.getByText('Poules')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByText('print.print'));
    });
    expect(platform.print).toHaveBeenCalledWith('<p>doc</p>');
    expect(onClose).toHaveBeenCalledWith('print');
  });

  it('PDF absent sans la capacité, présent avec (ADR-0021) ; nom assaini (#2635)', async () => {
    renderDialog(false);
    expect(screen.queryByText('print.save_pdf')).not.toBeInTheDocument();
    cleanup();
    const exportPdf = vi.fn(async () => true);
    const platform = fakePlatform({ over: { exportPdf } });
    const onClose = vi.fn();
    render(
      <PlatformProvider
        platform={{ ...platform, capabilities: { ...platform.capabilities, printToPdf: true } }}
      >
        <DocumentPrintDialog
          title="t"
          html="<p>doc</p>"
          pdfFileName="Poules_Épée: M20/Dames.pdf"
          onClose={onClose}
        />
      </PlatformProvider>
    );
    await act(async () => {
      fireEvent.click(screen.getByText('print.save_pdf'));
    });
    expect(exportPdf).toHaveBeenCalledWith('<p>doc</p>', {
      title: 'print.save_pdf',
      suggestedName: 'Poules_Épée-M20-Dames.pdf',
    });
    expect(onClose).toHaveBeenCalledWith('pdf');
  });

  it('Annuler : rien rendu, rien imprimé', () => {
    const { onClose, platform } = renderDialog(false);
    fireEvent.click(screen.getByText('actions.cancel'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClose.mock.calls[0][0]).toBeUndefined();
    expect(platform.print).not.toHaveBeenCalled();
  });
});
