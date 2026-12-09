/**
 * BPM - Escrime - Impression des feuilles de poule du tour (#2602, #2603, docs/adr/0064)
 * Une seule boîte : champ « Poules » (vide = toutes, ou « 1-2;4-5 »), aperçu, impression et PDF.
 * Choix par défaut selon l'avancement : poules à jouer, puis seulement les nouvelles ou
 * modifiées si certaines sont déjà imprimées à jour.
 * Licensed under GPL-3.0
 */
import React, { useEffect, useId, useMemo, useState } from 'react';
import type { Pool } from '../../../shared/types';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';
import DocumentPrintDialog from '../print/DocumentPrintDialog';
import PrintStateBadge from '../print/PrintStateBadge';
import type { PrintTracking } from '../../hooks/usePrintTracking';
import {
  poolSheetDocument,
  type PrintOutput,
  type PrintedDocumentRef,
} from '../../../shared/domain/printing/printFingerprint';
import { documentPrintStatus } from '../../../shared/domain/printing/printStatus';
import {
  defaultPrintSelection,
  formatNumberSelection,
  parseNumberSelection,
} from '../../../shared/domain/printing/printSelection';
import { isPoolComplete } from '../../../shared/domain/pools/poolCompletion';
import { logger, LogCategory } from '../../../shared/services/logger';

export interface PoolsPrintDialogProps {
  /** Poules du tour courant */
  pools: Pool[];
  printTracking?: PrintTracking;
  /** Poules cochées à l'ouverture (carte d'une poule) ; absent : choix selon l'avancement */
  initialNumbers?: number[];
  /** HTML des feuilles des poules choisies */
  buildHtml: (pools: Pool[]) => Promise<string>;
  /** Nom du PDF des poules choisies */
  fileName: (pools: Pool[]) => string;
  /** Référence de la feuille telle qu'elle sort (piste imprimée) ; défaut : piste de la poule */
  sheetDocument?: (pool: Pool) => PrintedDocumentRef;
  onClose: () => void;
}

const defaultSheetDocument = (pool: Pool) => poolSheetDocument(pool);

export const PoolsPrintDialog: React.FC<PoolsPrintDialogProps> = ({
  pools,
  printTracking,
  initialNumbers,
  buildHtml,
  fileName,
  sheetDocument = defaultSheetDocument,
  onClose,
}) => {
  const { t } = useTranslation();
  const fieldId = useId();
  const index = printTracking?.index;
  const numbers = useMemo(() => pools.map(p => p.number), [pools]);
  const statusOf = (pool: Pool) => (index ? documentPrintStatus(sheetDocument(pool), index) : null);

  // Choix initial figé à l'ouverture : une impression enregistrée ne le change pas sous les yeux
  const [text, setText] = useState(() =>
    formatNumberSelection(
      initialNumbers ??
        defaultPrintSelection(
          pools.map(p => ({
            number: p.number,
            finished: isPoolComplete(p),
            state: index ? documentPrintStatus(sheetDocument(p), index).state : null,
          }))
        )
    )
  );
  const parsed = parseNumberSelection(text, numbers);
  const selected = useMemo(
    () =>
      parsed === null
        ? []
        : parsed.length === 0
          ? pools
          : pools.filter(p => parsed.includes(p.number)),
    // parsed est recalculé à chaque rendu : la clé textuelle suffit
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sélection dérivée du texte saisi
    [pools, text]
  );
  const unprinted = index ? pools.filter(p => statusOf(p)?.state !== 'printed') : [];

  // HTML affiché et poules dont il est fait : la sortie enregistre ce qui sort, même si la
  // sélection a changé pendant la reconstruction (docs/adr/0064)
  const [built, setBuilt] = useState<{ html: string; docs: PrintedDocumentRef[] } | null>(null);
  const selectionKey = selected.map(p => p.id).join(',');
  useEffect(() => {
    if (selected.length === 0) return;
    let stale = false;
    // Références prises avec l'aperçu : piste imprimée comprise
    const docs = selected.map(sheetDocument);
    buildHtml(selected)
      .then(h => {
        if (!stale) setBuilt({ html: h, docs });
      })
      .catch(e => logger.error(LogCategory.UI, 'Feuilles de poule : HTML', e as Error));
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reconstruit quand la sélection change
  }, [selectionKey, buildHtml, sheetDocument]);

  const close = (output?: PrintOutput) => {
    // Feuilles sorties : enregistrées avec leur empreinte (docs/adr/0064)
    if (output && built && built.docs.length > 0) void printTracking?.record(output, built.docs);
    onClose();
  };

  const options = (
    <>
      <label className="print-doc-field" htmlFor={fieldId}>
        <span className="print-doc-legend">{t('printTracking.pools_field')}</span>
        <input
          id={fieldId}
          type="text"
          className="form-input"
          value={text}
          placeholder={t('printTracking.pools_all_placeholder')}
          aria-invalid={parsed === null}
          aria-describedby={`${fieldId}-hint`}
          data-testid="pools-print-selection"
          onChange={e => setText(e.target.value)}
        />
      </label>
      <small
        id={`${fieldId}-hint`}
        className={parsed === null ? 'print-dialog__error' : 'print-doc-count'}
      >
        {parsed === null
          ? t('printTracking.pools_invalid', { max: Math.max(...numbers, 1) })
          : t('printTracking.pools_selected', {
              count: selected.length,
              list: formatNumberSelection(selected.map(p => p.number))
                .split(';')
                .join(', '),
            })}
      </small>
      <div className="print-doc-quick">
        <Button size="sm" onClick={() => setText('')} data-testid="pools-print-all">
          {t('printTracking.pools_all_short', { count: pools.length })}
        </Button>
        {index && unprinted.length > 0 && unprinted.length < pools.length && (
          <Button
            size="sm"
            onClick={() => setText(formatNumberSelection(unprinted.map(p => p.number)))}
            data-testid="pools-print-unprinted"
          >
            {t('printTracking.pools_unprinted', { count: unprinted.length })}
          </Button>
        )}
      </div>
      {index && (
        <ul className="print-doc-list" aria-label={t('printTracking.pools_states')}>
          {pools.map(p => (
            <li key={p.id} className="print-doc-item">
              {t('printTracking.pool_n', { n: p.number })}
              <PrintStateBadge status={statusOf(p)} variant="dot" className="print-round-state" />
            </li>
          ))}
        </ul>
      )}
    </>
  );

  return (
    <DocumentPrintDialog
      title={t('printTracking.pools_title')}
      html={built?.html ?? null}
      options={options}
      pdfFileName={fileName(selected.length > 0 ? selected : pools)}
      empty={selected.length === 0}
      onClose={close}
    />
  );
};

export default PoolsPrintDialog;
