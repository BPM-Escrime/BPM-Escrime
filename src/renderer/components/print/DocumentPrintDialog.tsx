/**
 * BPM - Escrime - Impression d'un document de l'épreuve avec ses choix (#2603, docs/adr/0064)
 * Bureau : la boîte d'impression intégrée (aperçu, imprimante, « Enregistrer en PDF ») reçoit les
 * choix du document (poules, tours, format) en tête de ses réglages ; l'aperçu suit ces choix.
 * Navigateur : mêmes choix, puis la boîte d'impression du navigateur (PlatformServices.print).
 * La sortie faite (impression ou PDF) est rendue à l'écran, qui l'enregistre (recordPrint).
 * Licensed under GPL-3.0
 */
import React, { Suspense, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePlatform } from '../../platform/PlatformContext';
import { useTranslation } from '../../hooks/useTranslation';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import type { PrintOutput } from '../../../shared/domain/printing/printFingerprint';
import { exportFileName } from '../../../shared/utils/fileNames';

const PrintDialog = React.lazy(() => import('./PrintDialog'));

export interface DocumentPrintDialogProps {
  title: React.ReactNode;
  /** HTML à imprimer pour les choix courants ; null : en cours de construction */
  html: string | null;
  /** Choix du document, affichés au-dessus des réglages d'impression */
  options?: React.ReactNode;
  /** Nom proposé pour le PDF (avec ou sans « .pdf ») */
  pdfFileName: string;
  /** Rien à sortir avec les choix courants */
  empty?: boolean;
  /** Sortie faite (output) ou boîte fermée sans sortie (undefined) */
  onClose: (output?: PrintOutput) => void;
}

const withoutPdfExtension = (name: string) => name.replace(/\.pdf$/i, '');

export const DocumentPrintDialog: React.FC<DocumentPrintDialogProps> = ({
  title,
  html,
  options,
  pdfFileName,
  empty = false,
  onClose,
}) => {
  const platform = usePlatform();
  const printDialog = platform.desktop?.printDialog;
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Bureau : boîte intégrée, aperçu exact du document choisi
  if (printDialog) {
    if (html === null) return null;
    return createPortal(
      <Suspense fallback={null}>
        <PrintDialog
          html={html}
          printDialog={printDialog}
          title={title}
          documentOptions={options}
          pdfTitle={withoutPdfExtension(pdfFileName)}
          outputDisabled={empty}
          onDone={result => onClose(result.success && !result.canceled ? result.output : undefined)}
        />
      </Suspense>,
      document.body
    );
  }

  // Navigateur : choix, puis boîte du navigateur ; PDF si le poste sait le produire
  const run = async (output: PrintOutput) => {
    if (!html) return;
    setBusy(true);
    setError('');
    try {
      if (output === 'print') {
        await platform.print(html);
        onClose('print');
      } else if (platform.exportPdf) {
        const saved = await platform.exportPdf(html, {
          title: t('print.save_pdf'),
          suggestedName: exportFileName([withoutPdfExtension(pdfFileName)], 'pdf'),
        });
        if (saved) onClose('pdf');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t('print.failed'));
    } finally {
      setBusy(false);
    }
  };
  const disabled = busy || empty || html === null;
  return createPortal(
    <Modal
      title={title}
      onClose={() => onClose()}
      elevated
      footer={
        <>
          {platform.capabilities.printToPdf && platform.exportPdf && (
            <Button onClick={() => void run('pdf')} disabled={disabled}>
              {t('print.save_pdf')}
            </Button>
          )}
          <Button onClick={() => onClose()} disabled={busy}>
            {t('actions.cancel')}
          </Button>
          <Button variant="primary" onClick={() => void run('print')} disabled={disabled}>
            {t('print.print')}
          </Button>
        </>
      }
    >
      <div className="print-dialog__document">{options}</div>
      {error && (
        <p className="print-dialog__error" role="alert">
          {error}
        </p>
      )}
    </Modal>,
    document.body
  );
};

export default DocumentPrintDialog;
