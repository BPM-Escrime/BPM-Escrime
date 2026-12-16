/**
 * BPM - Escrime - Modales d'export de la compétition (extrait de
 * CompetitionView, #1599)
 * Licensed under GPL-3.0
 */
import React, { Suspense } from 'react';
import type { Competition, Fencer, Pool, PoolRanking } from '../../../shared/types';
import type { FinalResult, TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import type { FinalRankingEntry } from '../../../shared/domain/ranking/finalRanking';
import type { Phase } from '../../hooks/useCompetitionSession';
import type { useExport } from '../../hooks/useExport';
import { useOperation } from '../common/OperationProgress';
import { useToast } from '../Toast';
import { saveCompetitionFile, useFilesApi } from '../../api/filesApi';
import { usePlatform } from '../../platform/PlatformContext';
import type { CompetitionModalFlags } from './modalFlags';
import type { PrintedDocumentRef } from '../../../shared/domain/printing/printFingerprint';
import type { PrintTracking } from '../../hooks/usePrintTracking';

const ExportCenterModal = React.lazy(() => import('./ExportCenterModal'));
const PoolsPrintDialog = React.lazy(() => import('./PoolsPrintDialog'));

interface CompetitionExportModalsProps {
  modals: CompetitionModalFlags;
  competition: Competition;
  setCurrentPhase: (phase: Phase) => void;
  fencers: Fencer[];
  pools: Pool[];
  overallRanking: PoolRanking[];
  finalResults: FinalResult[];
  /** Classement final complet, comme l'écran des résultats (docs/adr/0043 F4d, #2823) */
  resultsRanking: FinalRankingEntry[];
  tableauMatches: TableauMatch[];
  isLaserSabre: boolean;
  exports: ReturnType<typeof useExport>;
  /** Boîte d'impression des feuilles de poule : choix des poules, aperçu, PDF (#2603) */
  poolsPrint: {
    request: { numbers?: number[] } | null;
    open: () => void;
    close: () => void;
    buildHtml: (pools: Pool[]) => Promise<string>;
    fileName: (pools: Pool[]) => string;
    /** Référence de la feuille telle qu'elle sort (piste imprimée, docs/adr/0064) */
    sheetDocument?: (pool: Pool) => PrintedDocumentRef;
    printTracking?: PrintTracking;
  };
}

const CompetitionExportModals: React.FC<CompetitionExportModalsProps> = ({
  modals,
  competition,
  setCurrentPhase,
  fencers,
  pools,
  overallRanking,
  finalResults,
  resultsRanking,
  tableauMatches,
  isLaserSabre,
  exports,
  poolsPrint,
}) => {
  const { showToast, showActionableError } = useToast();
  const { runOperation } = useOperation();
  const files = useFilesApi();
  const platform = usePlatform();
  const {
    exportFencersList,
    exportRanking,
    exportRankingExcelCSV,
    exportResults,
    exportResultsHTML,
    exportResultsXML,
    exportDetailedStats,
  } = exports;
  return (
    <>
      {poolsPrint.request && pools.length > 0 && (
        <Suspense fallback={null}>
          <PoolsPrintDialog
            pools={pools}
            printTracking={poolsPrint.printTracking}
            initialNumbers={poolsPrint.request.numbers}
            buildHtml={poolsPrint.buildHtml}
            fileName={poolsPrint.fileName}
            sheetDocument={poolsPrint.sheetDocument}
            onClose={poolsPrint.close}
          />
        </Suspense>
      )}
      {modals.showExportCenter && (
        <Suspense fallback={null}>
          <ExportCenterModal
            fencers={fencers}
            pools={pools}
            overallRanking={overallRanking}
            finalResults={finalResults}
            resultsRanking={resultsRanking}
            tableauMatchesCount={tableauMatches.length}
            isLaserSabre={isLaserSabre}
            onClose={() => modals.setShowExportCenter(false)}
            exportFencersList={exportFencersList}
            printPoolsPDF={() => {
              modals.setShowExportCenter(false);
              poolsPrint.open();
            }}
            exportRanking={exportRanking}
            exportRankingExcelCSV={exportRankingExcelCSV}
            exportResults={exportResults}
            exportResultsHTML={exportResultsHTML}
            exportResultsXML={exportResultsXML}
            exportDetailedStats={exportDetailedStats}
            onGoToTableau={() => {
              setCurrentPhase('tableau');
              modals.setShowExportCenter(false);
            }}
            onGoToResults={() => {
              setCurrentPhase('results');
              modals.setShowExportCenter(false);
            }}
            onExportCompetition={() => {
              // Contenu par le contrat, enregistré par la plateforme (ADR-0021)
              void runOperation('export', () =>
                saveCompetitionFile(files, platform, competition.id)
              )
                .then(saved => saved && showToast('Compétition exportée', 'success'))
                .catch(err => showActionableError('messages.export_competition_failed', err));
            }}
          />
        </Suspense>
      )}
    </>
  );
};

export default React.memo(CompetitionExportModals);
