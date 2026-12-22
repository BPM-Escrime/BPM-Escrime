/**
 * BPM - Escrime - TableauToolbar
 * Barre d'outils du tableau à élimination directe
 * Licensed under GPL-3.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { Fencer } from '../../../shared/types';
import { useTranslation } from '../../hooks/useTranslation';
import { useDeveloperMode } from '../../hooks/useDeveloperMode';
import { ChartColumn, ClipboardList, LayoutGrid, Triangle, Trophy, Undo2 } from 'lucide-react';
import { Icon } from '../common/Icon';
import PrintButton from '../print/PrintButton';
import type {
  DocumentPrintStatus,
  PrintSummary,
} from '../../../shared/domain/printing/printStatus';

/** Impressions du tableau (#2602) et état des documents (#2603) */
export interface TableauPrintMenu {
  /** État des feuilles de match imprimables */
  sheets?: PrintSummary | null;
  /** État de l'arbre entier */
  tree?: DocumentPrintStatus | null;
  /** Boîte d'impression des feuilles de match (tours, aperçu, PDF) */
  onPrintSheets: () => void;
  /** Boîte d'impression de l'arbre entier (format, aperçu, PDF) */
  onPrintTree: () => void;
}

interface TableauToolbarProps {
  tableauSize: number;
  rankingCount: number;
  arenaCount: number;
  autoAssignArenas: boolean;
  onAutoAssignToggle: (enabled: boolean) => void;
  /** Case « Assignation auto » dans Options : vues sans en-tête de tour (#2928) */
  autoAssignInMenu: boolean;
  replaceReferees: boolean;
  /** Absent : pas d'affectation d'arbitres par tour, case « Remplacer » masquée */
  onReplaceRefereesToggle?: (replace: boolean) => void;
  onBulkDeassign: () => void;
  onAutoFillScores: () => void;
  /** Annulation discrète du dernier placement (#1301) : absent = masquée */
  onUndo?: () => void;
  viewMode: 'full' | 'pending';
  onViewModeToggle: () => void;
  pyramidViewMode: boolean;
  onPyramidViewModeToggle: () => void;
  printMenu: TableauPrintMenu;
  champion: Fencer | null | undefined;
  /** Recherche d'un match par code court (#2476), en tête des boutons de droite */
  codeSearch?: React.ReactNode;
}

const TableauToolbarComponent: React.FC<TableauToolbarProps> = ({
  tableauSize,
  rankingCount,
  arenaCount,
  autoAssignArenas,
  onAutoAssignToggle,
  autoAssignInMenu,
  replaceReferees,
  onReplaceRefereesToggle,
  onBulkDeassign,
  onAutoFillScores,
  onUndo,
  viewMode,
  onViewModeToggle,
  pyramidViewMode,
  onPyramidViewModeToggle,
  printMenu,
  champion,
  codeSearch,
}) => {
  const { t } = useTranslation();
  // Remplissage automatique des scores : outil de démonstration, de test et de formation (#2378)
  const developerMode = useDeveloperMode();
  const [fabOpen, setFabOpen] = useState(false);
  const fabRef = useRef<HTMLDivElement>(null);

  // Close FAB when clicking outside
  useEffect(() => {
    if (!fabOpen) return;
    const handler = (e: MouseEvent) => {
      if (fabRef.current && !fabRef.current.contains(e.target as Node)) {
        setFabOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [fabOpen]);

  const closeAndRun = (fn: () => void) => {
    setFabOpen(false);
    fn();
  };

  return (
    <div className="tt-bar">
      {/* Left: title + champion */}
      <div className="tt-left">
        <h2 className="tt-title">
          {t('tableauToolbar.title', { n: tableauSize })}
          <span className="tt-title-sub">{t('tableauToolbar.qualified', { n: rankingCount })}</span>
        </h2>
        {champion && (
          <div className="tt-champion">
            <Icon icon={Trophy} /> {champion.lastName} {champion.firstName}
          </div>
        )}
      </div>

      {/* Right: view toggles + FAB */}
      <div className="tt-right">
        {codeSearch}
        {onUndo && (
          <button onClick={onUndo} className="tt-toggle" title={t('tableauToolbar.undo')}>
            <Icon icon={Undo2} /> {t('tableauToolbar.undo')}
          </button>
        )}
        {/* View mode toggles — toujours visibles */}
        <button
          onClick={onViewModeToggle}
          className={`tt-toggle${viewMode === 'pending' ? ' is-active' : ''}`}
          title={
            viewMode === 'full' ? t('tableauToolbar.match_list') : t('tableauToolbar.full_bracket')
          }
        >
          {viewMode === 'full' ? (
            <>
              <Icon icon={ClipboardList} /> {t('tableauToolbar.match_list')}
            </>
          ) : (
            <>
              <Icon icon={ChartColumn} /> {t('tableauToolbar.bracket')}
            </>
          )}
        </button>
        <button
          onClick={onPyramidViewModeToggle}
          className={`tt-toggle${pyramidViewMode ? ' is-pyramid' : ''}`}
          title={
            pyramidViewMode ? t('tableauToolbar.bracket_view') : t('tableauToolbar.pyramid_view')
          }
        >
          {pyramidViewMode ? (
            <>
              <Icon icon={LayoutGrid} /> {t('tableauToolbar.bracket')}
            </>
          ) : (
            <>
              <Icon icon={Triangle} /> {t('tableauToolbar.pyramid')}
            </>
          )}
        </button>

        {/* Deux boutons : la boîte d'impression propose les choix, l'aperçu et le PDF (#2602) ;
            pastille d'état des documents (#2603) */}
        <PrintButton
          label={t('printTracking.sheets_title')}
          title={`${t('printTracking.sheets_title')} (Ctrl+P)`}
          shortcut="Control+P"
          status={printMenu.sheets}
          onClick={printMenu.onPrintSheets}
          data-testid="tableau-print-sheets"
        />
        <PrintButton
          label={t('printTracking.tree_title')}
          status={printMenu.tree}
          onClick={printMenu.onPrintTree}
          data-testid="tableau-print-tree"
        />

        {/* FAB */}
        <div className="tableau-fab-wrapper" ref={fabRef}>
          <button
            className="tableau-fab-trigger"
            onClick={() => setFabOpen(o => !o)}
            title={t('tableauToolbar.options_title')}
          >
            {fabOpen ? '✕' : '⋮'} {t('tableauToolbar.options')}
          </button>

          {fabOpen && (
            <div className="tableau-fab-menu">
              {arenaCount > 0 && (
                <>
                  <span className="tableau-fab-section-label">{t('tableauToolbar.strips')}</span>
                  {autoAssignInMenu && (
                    <label className={`tt-fab-check${autoAssignArenas ? ' is-on' : ''}`}>
                      <input
                        type="checkbox"
                        checked={autoAssignArenas}
                        onChange={e => onAutoAssignToggle(e.target.checked)}
                      />
                      {t('tableauToolbar.auto_assign')}
                    </label>
                  )}
                  <button
                    className="tableau-fab-item tableau-fab-item--danger"
                    onClick={() => closeAndRun(onBulkDeassign)}
                  >
                    {t('tableauToolbar.unassign')}
                  </button>
                  {(developerMode || onReplaceRefereesToggle) && (
                    <div className="tableau-fab-divider" />
                  )}
                </>
              )}

              {onReplaceRefereesToggle && (
                <>
                  <span className="tableau-fab-section-label">{t('tableauToolbar.referees')}</span>
                  <label className={`tt-fab-check${replaceReferees ? ' is-on' : ''}`}>
                    <input
                      type="checkbox"
                      checked={replaceReferees}
                      onChange={e => onReplaceRefereesToggle(e.target.checked)}
                    />
                    {t('tableauReferee.round_replace')}
                  </label>
                  {developerMode && <div className="tableau-fab-divider" />}
                </>
              )}

              {developerMode && (
                <>
                  <span className="tableau-fab-section-label">{t('tableauToolbar.actions')}</span>
                  <button
                    className="tableau-fab-item"
                    onClick={() => closeAndRun(onAutoFillScores)}
                  >
                    {t('tableauToolbar.autofill')}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const TableauToolbar = React.memo(TableauToolbarComponent);
export default TableauToolbar;
