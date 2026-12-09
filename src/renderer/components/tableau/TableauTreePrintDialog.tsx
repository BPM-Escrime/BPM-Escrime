/**
 * BPM - Escrime - Impression de l'arbre entier du tableau (#2602, #2603)
 * Une boîte : format (A4 ou A3), aperçu, impression et PDF. L'arbre sorti est enregistré avec son
 * empreinte (docs/adr/0064).
 * Licensed under GPL-3.0
 */
import React, { useEffect, useState } from 'react';
import type { BracketTreePaper } from '../../../shared/utils/pdfExport/bracketTreePdf';
import type {
  PrintOutput,
  PrintedDocumentRef,
} from '../../../shared/domain/printing/printFingerprint';
import { useTranslation } from '../../hooks/useTranslation';
import DocumentPrintDialog from '../print/DocumentPrintDialog';
import { logger, LogCategory } from '../../../shared/services/logger';

interface TableauTreePrintDialogProps {
  paper: BracketTreePaper;
  onPaperChange: (paper: BracketTreePaper) => void;
  buildHtml: (paper: BracketTreePaper) => Promise<string>;
  fileName: string;
  /** Arbre courant (empreinte) : celui de l'aperçu construit est enregistré à la sortie */
  document?: PrintedDocumentRef;
  onPrinted: (output: PrintOutput, printed?: PrintedDocumentRef) => void;
  onClose: () => void;
}

export const TableauTreePrintDialog: React.FC<TableauTreePrintDialogProps> = ({
  paper,
  onPaperChange,
  buildHtml,
  fileName,
  document,
  onPrinted,
  onClose,
}) => {
  const { t } = useTranslation();
  // HTML affiché et arbre dont il est fait : un score arrivé pendant la boîte ouverte ne marque
  // pas imprimé un arbre qui n'est pas sorti (docs/adr/0064)
  const [built, setBuilt] = useState<{ html: string; doc?: PrintedDocumentRef } | null>(null);
  useEffect(() => {
    let stale = false;
    const doc = document;
    buildHtml(paper)
      .then(h => {
        if (!stale) setBuilt({ html: h, doc });
      })
      .catch(e => logger.error(LogCategory.UI, 'Arbre entier : HTML', e as Error));
    return () => {
      stale = true;
    };
  }, [buildHtml, paper, document]);

  return (
    <DocumentPrintDialog
      title={t('printTracking.tree_title')}
      html={built?.html ?? null}
      pdfFileName={fileName}
      options={
        <fieldset className="print-doc-field">
          <legend className="print-doc-legend">{t('printTracking.tree_paper')}</legend>
          <div className="print-doc-list">
            {(['a4', 'a3'] as const).map(p => (
              <label key={p} className="print-doc-check">
                <input
                  type="radio"
                  name="tableau-tree-paper"
                  checked={paper === p}
                  data-testid={`tableau-tree-paper-${p}`}
                  onChange={() => onPaperChange(p)}
                />
                {p.toUpperCase()}
              </label>
            ))}
          </div>
        </fieldset>
      }
      onClose={output => {
        if (output && built) onPrinted(output, built.doc);
        onClose();
      }}
    />
  );
};

export default TableauTreePrintDialog;
