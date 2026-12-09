/**
 * BPM - Escrime - Pastille d'état d'impression (#2603, docs/adr/0064)
 * Même code couleur partout : bleu « Nouveau » (rien ou du nouveau à imprimer), vert ✓ (tout est
 * imprimé et à jour), orange ⚠ (imprimé puis modifié). Infobulle : heure, sortie, poste.
 * Licensed under GPL-3.0
 */
import React from 'react';
import { Check, TriangleAlert } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';
import type {
  DocumentPrintStatus,
  PrintRecord,
  PrintState,
  PrintSummary,
} from '../../../shared/domain/printing/printStatus';

type TFn = ReturnType<typeof useTranslation>['t'];

/** Heure de l'impression ; date en plus si ce n'est pas aujourd'hui */
export function printTime(at: string, now: Date = new Date()): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === now.toDateString()
    ? time
    : `${d.toLocaleDateString(undefined, { day: '2-digit', month: '2-digit' })} ${time}`;
}

/** « 14:32, papier, poste-2 » : heure, sortie, auteur (poste distant) */
function lastText(t: TFn, last: PrintRecord | undefined): string {
  if (!last) return '';
  const parts = [
    printTime(last.at),
    last.output === 'pdf' ? t('printTracking.output_pdf') : t('printTracking.output_print'),
    last.author ?? '',
  ].filter(Boolean);
  return parts.join(', ');
}

/** Texte de l'infobulle d'un document ou d'un ensemble de documents */
export function printStateText(t: TFn, status: DocumentPrintStatus | PrintSummary | null): string {
  if (!status || status.state === null) return '';
  const last = lastText(t, status.last);
  const summary =
    'total' in status && status.total > 1
      ? ` — ${t('printTracking.summary', {
          printed: status.printed,
          total: status.total,
          modified: status.modified,
          fresh: status.fresh,
        })}`
      : '';
  switch (status.state) {
    case 'printed':
      return t('printTracking.state_printed', { last }) + summary;
    case 'modified':
      return t('printTracking.state_modified', { last }) + summary;
    default:
      return t('printTracking.state_new') + summary;
  }
}

interface PrintStateBadgeProps {
  status: DocumentPrintStatus | PrintSummary | null | undefined;
  /** `pill` : sur un bouton à libellé ; `dot` : sur une icône ou une ligne */
  variant?: 'pill' | 'dot';
  className?: string;
}

const ICON: Record<PrintState, React.ReactNode> = {
  printed: <Check size={11} strokeWidth={3} aria-hidden="true" />,
  modified: <TriangleAlert size={11} strokeWidth={2.5} aria-hidden="true" />,
  new: null,
};

export const PrintStateBadge: React.FC<PrintStateBadgeProps> = ({
  status,
  variant = 'pill',
  className,
}) => {
  const { t } = useTranslation();
  if (!status || status.state === null) return null;
  const text = printStateText(t, status);
  const label =
    status.state === 'new'
      ? t('printTracking.badge_new')
      : status.state === 'modified'
        ? t('printTracking.badge_modified')
        : t('printTracking.badge_printed');
  return (
    <span
      className={`print-state print-state--${variant} is-${status.state}${className ? ` ${className}` : ''}`}
      title={text}
      role="status"
      aria-label={text}
      data-print-state={status.state}
    >
      {variant === 'pill' ? (
        <>
          {ICON[status.state]}
          <span className="print-state-label">{label}</span>
        </>
      ) : (
        ICON[status.state]
      )}
    </span>
  );
};

export default PrintStateBadge;
