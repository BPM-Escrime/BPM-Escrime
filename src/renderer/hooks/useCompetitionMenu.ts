/**
 * BPM - Escrime - Actions du menu natif pour la vue compétition (extrait de CompetitionView, #1599)
 * Licensed under GPL-3.0
 */
import type { Dispatch, SetStateAction } from 'react';
import type { Fencer, PoolRanking } from '../../shared/types';
import type { FinalResult } from '../../shared/domain/tableau/tableauTypes';
import { useOperation } from '../components/common/OperationProgress';
import { useToast } from '../components/Toast';
import type { ImportData } from './useCompetitionImport';
import type { Phase } from './useCompetitionSession';
import type { ExportResultRow, useExport } from './useExport';
import { useMenuEvents } from './useMenuEvents';
import { useTranslation } from './useTranslation';
import { DATA_FILE_FILTERS, openDataFile, saveDataFile, useFilesApi } from '../api/filesApi';
import { usePlatform } from '../platform/PlatformContext';
import { useIsClientStation } from '../components/app/ClientConnectionControl';
import { selectNextPhase } from '../components/competition/phaseRegistry';

interface UseCompetitionMenuParams {
  competitionId: string;
  currentPhase: Phase;
  fencers: Fencer[];
  hasPools: boolean;
  overallRanking: PoolRanking[];
  finalResults: FinalResult[];
  /** Classement final complet de l'écran (docs/adr/0043 F4d, #2823) ; absent : tableau seul */
  resultsRankingRef?: { readonly current: ExportResultRow[] | null };
  isLaserSabre: boolean;
  exports: ReturnType<typeof useExport>;
  loadFencers: () => void;
  setImportData: Dispatch<SetStateAction<ImportData | null>>;
  setShowPropertiesModal: Dispatch<SetStateAction<boolean>>;
  setShowAddFencerModal: Dispatch<SetStateAction<boolean>>;
}

/** Branche les commandes du menu natif (propriétés, exports, imports) sur la compétition. */
export function useCompetitionMenu({
  competitionId,
  currentPhase,
  fencers,
  hasPools,
  overallRanking,
  finalResults,
  resultsRankingRef,
  isLaserSabre,
  exports,
  loadFencers,
  setImportData,
  setShowPropertiesModal,
  setShowAddFencerModal,
}: UseCompetitionMenuParams) {
  const { showToast, showActionableError } = useToast();
  const { runOperation } = useOperation();
  const { t } = useTranslation();
  const files = useFilesApi();
  const platform = usePlatform();
  const { exportFencersList, exportRanking, exportResults } = exports;
  // Poste client (#2725) : archives et photos sont des fichiers du poste serveur, qui a l'épreuve
  const clientStation = useIsClientStation() === true;
  const serverOnly = () => {
    if (clientStation) showToast(t('client.server_only'), 'warning');
    return clientStation;
  };

  useMenuEvents({
    currentPhase,
    onShowProperties: () => setShowPropertiesModal(true),
    onShowAddFencer: () => setShowAddFencerModal(true),
    onExportFencers: format => exportFencersList(fencers, format),
    // Fichiers de données : contenu par le contrat, dialogue par la plateforme (ADR-0021)
    // Poste client : indication ; refus du contrat : toast d'erreur (#2725)
    onExportFencersBpf: async () => {
      if (serverOnly()) return;
      try {
        const file = await runOperation('export', () => files.fencersArchive(competitionId));
        const saved = await saveDataFile(platform, file, {
          title: t('dialogs.exportFencersArchive'),
          filters: DATA_FILE_FILTERS.bpf,
        });
        if (!saved) return;
        const { count } = file;
        showToast(
          `${count} tireur${count !== 1 ? 's' : ''} exporté${count !== 1 ? 's' : ''} (.bpf)`,
          'success'
        );
      } catch (err) {
        showActionableError('fencerList.bpf_export_error', err);
      }
    },
    onExportPhotos: async () => {
      if (serverOnly()) return;
      try {
        const file = await runOperation('export', () => files.photosArchive(competitionId));
        const saved = await saveDataFile(platform, file, {
          title: t('dialogs.exportPhotos'),
          filters: DATA_FILE_FILTERS.zip,
        });
        if (!saved) return;
        const { count } = file;
        showToast(
          `${count} photo${count !== 1 ? 's' : ''} exportée${count !== 1 ? 's' : ''}`,
          'success'
        );
      } catch (err) {
        showActionableError('fencerList.export_error', err);
      }
    },
    onExportRanking: format => exportRanking(overallRanking, format, isLaserSabre),
    // Classement final complet, comme le Centre d'export (#2823)
    onExportResults: format => exportResults(resultsRankingRef?.current ?? finalResults, format),
    onExportResultsXML: () => {
      void exports.exportResultsXML();
    },
    // Export sans objet dans cette phase (#2394) : indication, pas d'échec silencieux
    onExportUnavailable: (format, phase) =>
      showToast(`Export « ${format} » non disponible dans cette phase (${phase})`, 'warning'),
    onImport: async (format, name, content) => {
      if (format === 'fencers-bpf') {
        if (serverOnly()) return;
        // Le menu ne lit plus l'archive : l'écran la choisit et l'importe par le contrat
        try {
          const picked = await openDataFile(platform, {
            title: t('fencerList.import_bpf'),
            filters: DATA_FILE_FILTERS.bpf,
          });
          if (!picked) return;
          await runOperation('import', () =>
            files.importFencersArchive(competitionId, picked.content)
          );
          loadFencers();
        } catch (err) {
          showActionableError('messages.import_archive_failed', err);
        }
        return;
      }
      setImportData({ format, filepath: name, content });
    },
    onNextPhase: selectNextPhase,
    loadFencers,
    hasPools,
    overallRanking,
    finalResults,
    isLaserSabre,
  });
}
