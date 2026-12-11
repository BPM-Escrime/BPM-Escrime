/**
 * BPM - Escrime - Barre d'outils de la vue Poules (extrait de CompetitionView, #1599)
 * Licensed under GPL-3.0
 */
import React from 'react';
import { Button } from '../common/Button';
import GlobalPoolColumnsMenu from '../pool/GlobalPoolColumnsMenu';
import WindowSizePresets from '../pool/WindowSizePresets';
import { useTranslation } from '../../hooks/useTranslation';
import { ListOrdered } from 'lucide-react';
import { usePoolNumbering } from '../../hooks/usePoolNumbering';
import PrintButton from '../print/PrintButton';
import type { PrintSummary } from '../../../shared/domain/printing/printStatus';

interface PoolsToolbarProps {
  isLaserSabre: boolean;
  /** Entrée en équipes : colonne « Cat. » proposée (#1864) */
  isTeamEntry?: boolean;
  poolCardSize: React.ComponentProps<typeof WindowSizePresets>['value'];
  onPoolCardSizeChange: React.ComponentProps<typeof WindowSizePresets>['onChange'];
  poolsViewMode: 'grid' | 'single';
  onPoolsViewModeChange: (mode: 'grid' | 'single') => void;
  poolCount: number;
  /** Ouvre la boîte d'impression des feuilles de poule (choix des poules, aperçu, PDF) */
  onPrint: () => void;
  /** État d'impression des feuilles de poule du tour (#2603) */
  printSummary?: PrintSummary | null;
  /** Champ « Poule (P3…) », en tête de barre */
  codeSearch?: React.ReactNode;
}

const PoolsToolbar: React.FC<PoolsToolbarProps> = ({
  isLaserSabre,
  isTeamEntry = false,
  poolCardSize,
  onPoolCardSizeChange,
  poolsViewMode,
  onPoolsViewModeChange,
  poolCount,
  onPrint,
  printSummary,
  codeSearch,
}) => {
  const { t } = useTranslation();
  const { numbering, toggleNumbering } = usePoolNumbering();
  return (
    <div className="pools-toolbar-1">
      {codeSearch}
      <GlobalPoolColumnsMenu isLaserSabre={isLaserSabre} hasCategory={isTeamEntry} />
      {/* Numérotage : bulles = placement dans la poule au lieu des initiales (#1864) */}
      <Button
        variant={numbering ? 'primary' : 'secondary'}
        onClick={toggleNumbering}
        aria-pressed={numbering}
        title={t('competitionView.numbering_title')}
        icon={<ListOrdered size={15} />}
      >
        {t('competitionView.numbering')}
      </Button>
      <WindowSizePresets value={poolCardSize} onChange={onPoolCardSizeChange} />
      <select
        className="form-input pools-toolbar-2"
        value={poolsViewMode}
        onChange={e => onPoolsViewModeChange(e.target.value as 'grid' | 'single')}
        title={t('competitionView.pools_mode')}
        aria-label={t('competitionView.pools_mode')}
      >
        <option value="grid">{t('competitionView.grid_view')}</option>
        <option value="single">{t('competitionView.single_view')}</option>
      </select>
      {/* Un bouton : la boîte d'impression propose les poules, l'aperçu et le PDF (#2602) ;
          pastille d'état des feuilles du tour (#2603) */}
      <PrintButton
        label={t('printTracking.print')}
        title={t('competitionView.print_title')}
        shortcut="Control+P"
        status={printSummary}
        onClick={onPrint}
        disabledReason={poolCount === 0 && t('disabledReason.no_pool')}
        data-testid="pools-print"
      />
    </div>
  );
};

export default React.memo(PoolsToolbar);
