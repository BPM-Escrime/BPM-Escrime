/**
 * BPM - Escrime - Bouton d'impression des poules et du tableau (#2602, #2603)
 * Un clic ouvre la boîte d'impression du document (choix, aperçu, PDF) : même bouton, même
 * pastille d'état dans les deux vues (suivi des impressions, docs/adr/0064).
 * Licensed under GPL-3.0
 */
import React from 'react';
import { Printer } from 'lucide-react';
import { Button } from '../common/Button';
import { Icon } from '../common/Icon';
import PrintStateBadge from './PrintStateBadge';
import type {
  DocumentPrintStatus,
  PrintSummary,
} from '../../../shared/domain/printing/printStatus';

interface PrintButtonProps {
  label: string;
  onClick: () => void;
  /** Infobulle (raccourci Ctrl+P) */
  title?: string;
  /** Raccourci clavier annoncé (aria-keyshortcuts), ex. « Control+P » */
  shortcut?: string;
  /** État des documents imprimés par ce bouton */
  status?: DocumentPrintStatus | PrintSummary | null;
  disabled?: boolean;
  /** Pourquoi l'impression est impossible : bouton inactif qui le dit (#2638) */
  disabledReason?: string | false | null;
  'data-testid'?: string;
}

export const PrintButton: React.FC<PrintButtonProps> = ({
  label,
  onClick,
  title,
  shortcut,
  status,
  disabled,
  disabledReason,
  'data-testid': testId,
}) => (
  <span className="print-button">
    <Button
      variant="primary"
      onClick={() => onClick()}
      title={title}
      disabled={disabled}
      disabledReason={disabledReason}
      aria-keyshortcuts={shortcut}
      data-testid={testId}
      icon={<Icon icon={Printer} />}
    >
      {label}
    </Button>
    {/* Hors du bouton : le bouton rogne ce qui dépasse de ses bords */}
    {status && <PrintStateBadge status={status} className="print-button-badge" />}
  </span>
);

export default PrintButton;
