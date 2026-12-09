/**
 * BPM - Escrime - Choix des feuilles de match du tableau, dans la boîte d'impression
 * (#2493, #2492, #2494 ; suivi des impressions #2603, docs/adr/0064) : matchs par feuille, saut de
 * page par piste, seulement les nouvelles ou modifiées, tours et tours de classement.
 * Licensed under GPL-3.0
 */

import React from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import { MAX_MATCHES_PER_PAGE_TABLEAU } from '../../../shared/utils/pdfConstants';
import { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { getRoundName } from '../../../shared/domain/tableau/tableauCalculations';
import { Button } from '../common/Button';
import type { PlacementPrintGroup } from './tableauPrintSelection';
import { isTableauMatchPlayable } from '../../../shared/domain/tableau/printableMatches';
import type { PrintSummary } from '../../../shared/domain/printing/printStatus';
import PrintStateBadge from '../print/PrintStateBadge';

/** État d'impression des feuilles (suivi des impressions, #2603, docs/adr/0064) */
export interface TableauSheetsPrintState {
  /** Seulement les feuilles nouvelles ou modifiées depuis l'impression */
  onlyUnprinted: boolean;
  setOnlyUnprinted: (value: boolean) => void;
  /** Feuille du match déjà imprimée, à jour */
  isPrinted: (match: TableauMatch) => boolean;
  roundStatus: (round: number) => PrintSummary | null;
  placementStatus: (key: string) => PrintSummary | null;
  /** Feuilles déjà imprimées d'un tour de classement */
  placementPrintedCount: (key: string) => number;
}

export interface TableauSheetsSelection {
  /** Matchs proposés : déjà filtrés par printableTableauMatches (#2493) */
  matches: TableauMatch[];
  selectedRounds: ReadonlySet<number>;
  placementGroups?: PlacementPrintGroup[];
  selectedPlacementRounds?: ReadonlySet<string>;
  printState?: TableauSheetsPrintState;
}

/** Nombre de feuilles de match qui sortiront avec ces choix */
export function countSelectedSheets({
  matches,
  selectedRounds,
  placementGroups = [],
  selectedPlacementRounds = new Set<string>(),
  printState,
}: TableauSheetsSelection): number {
  const skipPrinted = !!printState?.onlyUnprinted;
  const placementCount = placementGroups
    .filter(g => selectedPlacementRounds.has(g.key))
    .reduce(
      (n, g) => n + g.count - (skipPrinted ? printState!.placementPrintedCount(g.key) : 0),
      0
    );
  return (
    matches.filter(
      m =>
        selectedRounds.has(m.round) &&
        isTableauMatchPlayable(m) &&
        !(skipPrinted && printState!.isPrinted(m))
    ).length + placementCount
  );
}

interface TableauSheetsOptionsProps extends TableauSheetsSelection {
  /** Réglage du poste : matchs au résultat validé retirés (message si aucun reste) */
  pendingOnly?: boolean;
  matchesPerPage: number;
  setMatchesPerPage: (n: number) => void;
  /** Saut de page au changement de piste (#2494, défaut : coché) */
  stripPageBreak?: boolean;
  setStripPageBreak?: (value: boolean) => void;
  setSelectedRounds: (rounds: Set<number>) => void;
  setSelectedPlacementRounds?: (keys: Set<string>) => void;
}

const toggle = <T,>(set: ReadonlySet<T>, value: T, on: boolean): Set<T> => {
  const next = new Set(set);
  if (on) next.add(value);
  else next.delete(value);
  return next;
};

const TableauSheetsOptions: React.FC<TableauSheetsOptionsProps> = props => {
  const {
    matches,
    pendingOnly = false,
    matchesPerPage,
    setMatchesPerPage,
    stripPageBreak = true,
    setStripPageBreak,
    selectedRounds,
    setSelectedRounds,
    placementGroups = [],
    selectedPlacementRounds = new Set<string>(),
    setSelectedPlacementRounds,
    printState,
  } = props;
  const { t } = useTranslation();
  const selectedCount = countSelectedSheets(props);
  const playable = matches.filter(isTableauMatchPlayable);
  const rounds = [...new Set(playable.map(m => m.round))].sort((a, b) => b - a);
  return (
    <>
      {pendingOnly && (
        <p className="print-doc-count" data-testid="tableau-pdf-pending-only">
          {matches.length === 0 && placementGroups.length === 0
            ? t('tableauPdf.none_pending')
            : t('tableauPdf.pending_only')}
        </p>
      )}
      <span className="print-doc-legend">{t('tableauPdf.phases')}</span>
      {rounds.map(round => (
        <label key={round} className="print-doc-check">
          <input
            type="checkbox"
            checked={selectedRounds.has(round)}
            onChange={e => setSelectedRounds(toggle(selectedRounds, round, e.target.checked))}
          />
          {getRoundName(round)}
          {printState && (
            <PrintStateBadge
              status={printState.roundStatus(round)}
              variant="dot"
              className="print-round-state"
            />
          )}
          <span className="print-doc-count">
            ({t('tableauPdf.matches', { count: playable.filter(m => m.round === round).length })})
          </span>
        </label>
      ))}
      {placementGroups.length > 0 && (
        <>
          <span className="print-doc-legend">{t('tableauPdf.placement_phases')}</span>
          {placementGroups.map(g => (
            <label key={g.key} className="print-doc-check">
              <input
                type="checkbox"
                checked={selectedPlacementRounds.has(g.key)}
                onChange={e =>
                  setSelectedPlacementRounds?.(
                    toggle(selectedPlacementRounds, g.key, e.target.checked)
                  )
                }
              />
              {t('tableauPdf.placement_label', {
                from: g.fromPlace,
                to: g.toPlace,
                round: getRoundName(g.round, t),
              })}
              {printState && (
                <PrintStateBadge
                  status={printState.placementStatus(g.key)}
                  variant="dot"
                  className="print-round-state"
                />
              )}
              <span className="print-doc-count">
                ({t('tableauPdf.matches', { count: g.count })})
              </span>
            </label>
          ))}
        </>
      )}
      {printState && (
        <label className="print-doc-check">
          <input
            type="checkbox"
            data-testid="tableau-pdf-only-unprinted"
            checked={printState.onlyUnprinted}
            onChange={e => printState.setOnlyUnprinted(e.target.checked)}
          />
          {t('printTracking.only_unprinted')}
        </label>
      )}
      <span className="print-doc-legend">
        {t('tableauPdf.per_a4')}{' '}
        <span className="print-doc-count">
          {t('tableauPdf.max', { n: MAX_MATCHES_PER_PAGE_TABLEAU })}
        </span>
      </span>
      <div className="print-doc-per-page" role="group" aria-label={t('tableauPdf.per_a4')}>
        {Array.from({ length: MAX_MATCHES_PER_PAGE_TABLEAU }, (_, i) => i + 1).map(n => (
          <Button
            key={n}
            size="sm"
            variant={matchesPerPage === n ? 'primary' : 'secondary'}
            aria-pressed={matchesPerPage === n}
            className={matchesPerPage === n ? 'is-selected' : undefined}
            onClick={() => setMatchesPerPage(n)}
          >
            {n}
          </Button>
        ))}
      </div>
      {setStripPageBreak && (
        <label className="print-doc-check">
          <input
            type="checkbox"
            data-testid="tableau-pdf-strip-page-break"
            checked={stripPageBreak}
            onChange={e => setStripPageBreak(e.target.checked)}
          />
          {t('tableauPdf.strip_page_break')}
        </label>
      )}
      <p className="print-doc-count" data-testid="tableau-sheets-count">
        {t('tableauPdf.matches', { count: selectedCount })} →{' '}
        {t('tableauPdf.sheets', { count: Math.ceil(selectedCount / matchesPerPage) })}
      </p>
    </>
  );
};

export default TableauSheetsOptions;
