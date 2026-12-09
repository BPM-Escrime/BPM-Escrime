/**
 * BPM - Escrime - Impression de l'arbre entier du tableau (#2602, #2603)
 * Une boîte : format (A4 ou A3), aperçu, impression et PDF. L'arbre sorti est enregistré avec son
 * empreinte (docs/adr/0064).
 * Licensed under GPL-3.0
 */
import React, { useEffect, useState } from 'react';
import type { BracketTreePaper } from '../../../shared/utils/pdfExport/bracketTreePdf';
import type { PrintOutput } from '../../../shared/domain/printing/printFingerprint';
import { useTranslation } from '../../hooks/useTranslation';
import DocumentPrintDialog from '../print/DocumentPrintDialog';
import { logger, LogCategory } from '../../../shared/services/logger';

interface TableauTreePrintDialogProps {
  paper: BracketTreePaper;
  onPaperChange: (paper: BracketTreePaper) => void;
  buildHtml: (paper: BracketTreePaper) => Promise<string>;
  fileName: string;
  onPrinted: (output: PrintOutput) => void;
  onClose: () => void;
}

export const TableauTreePrintDialog: React.FC<TableauTreePrintDialogProps> = ({
  paper,
  onPaperChange,
  buildHtml,
  fileName,
  onPrinted,
  onClose,
}) => {
  const { t } = useTranslation();
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    let stale = false;
    buildHtml(paper)
      .then(h => {
        if (!stale) setHtml(h);
      })
      .catch(e => logger.error(LogCategory.UI, 'Arbre entier : HTML', e as Error));
    return () => {
      stale = true;
    };
  }, [buildHtml, paper]);

  return (
    <DocumentPrintDialog
      title={t('printTracking.tree_title')}
      html={html}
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
        if (output) onPrinted(output);
        onClose();
      }}
    />
  );
};

export default TableauTreePrintDialog;
