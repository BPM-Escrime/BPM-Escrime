/**
 * BPM - Escrime - Export Hook
 * Gestion des exports de données
 * Licensed under GPL-3.0
 */

import { useCallback } from 'react';
import { Competition, Fencer, Pool, PoolRanking, FencerStatus, Referee } from '../../shared/types';
import { logger, LogCategory } from '@shared/services/logger';
import { FinalResult } from '../../shared/domain/tableau/tableauTypes';
import {
  encodeFFFWin1252,
  exportFencersToTXT,
  exportFencersToFFF,
} from '../../shared/utils/fencerExport';
import type { XmlConsolationBracket } from '../../shared/utils/xmlTableauSuites';
import { fencersWithoutSplit, type SplitHistoryEntry } from '../../shared/domain/formula/splitPlan';
import { usePdfTemplateStore } from '../../features/pdfTemplates/hooks/usePdfTemplateStore';
import { useToast } from '../components/Toast';
import { usePlatform } from '../platform/PlatformContext';
import { formatQuestPerMatch } from '../../shared/utils/poolCalculations';
import {
  exportResultsHTML,
  exportRankingCSV,
  exportResultsXMLFFE,
  exportDetailedStatsCSV,
  withTableauMaxScore,
  type TableauMatchForXML,
  type XmlProfile,
} from '../../shared/utils/multiFormatExport';

import { computePoolStrips } from '../../shared/utils/poolStrips';
import { isSplitPool } from '../../shared/domain/pools/splitPool';
import {
  tableauStageEntrantIds,
  type TableauStageRecord,
} from '../../shared/domain/tableau/tableauStage';
import { useStripAvailability } from './useStripAvailability';
import { useBpmClient } from '../api/BpmClientContext';
import type { PoolStripQr } from '../../shared/utils/pdfExport';
import { withMatchCards } from '../services/poolCards';
import { exportFileName } from '../../shared/utils/fileNames';
import { fileLabel } from '../../shared/utils/pdfExport/fileLabels';
import { allPoolsFileName } from '../../shared/utils/pdfExport/fileNames';

/** Saisie distante active : URL du serveur et nombre de pistes (QR sur les feuilles) */
export interface PoolsRemoteInfo {
  serverUrl: string;
  arenaCount: number;
  /** Première piste de l'intervalle (1 par défaut) */
  stripStart?: number;
}

export function buildStripQrs(
  pools: Pool[],
  remote?: PoolsRemoteInfo
): Record<string, PoolStripQr> | undefined {
  if (!remote?.serverUrl) {
    // Saisie distante inactive : seul le numéro de piste assigné à la poule est imprimé (#1653)
    const assigned: Record<string, PoolStripQr> = {};
    for (const pool of pools) {
      if (pool.strip != null)
        assigned[pool.id] = {
          strip: pool.strip,
          // Poule dédoublée : toutes ses pistes (docs/adr/0074 §7)
          ...(isSplitPool(pool) ? { strips: pool.strips!.map(strip => ({ strip })) } : {}),
        };
    }
    return Object.keys(assigned).length > 0 ? assigned : undefined;
  }
  const strips = computePoolStrips(
    pools,
    remote.arenaCount,
    remote.stripStart,
    useStripAvailability.getState().unavailable
  );
  const out: Record<string, PoolStripQr> = {};
  const arenaUrl = (n: number) => `${remote.serverUrl}/arene${n}/arbitre`;
  for (const [poolId, strip] of strips) {
    const pool = pools.find(p => p.id === poolId);
    out[poolId] = {
      strip,
      url: arenaUrl(strip),
      // Poule dédoublée : un QR par piste (docs/adr/0074 §7)
      ...(pool && isSplitPool(pool)
        ? { strips: pool.strips!.map(n => ({ strip: n, url: arenaUrl(n) })) }
        : {}),
    };
  }
  return out;
}

/** Coordonnées du dépôt FTP saisies dans le centre d'export (#1331) */
export interface FtpPublishConfig {
  url: string;
  user: string;
  password: string;
}

/** Destination du XML de résultats : fichier local, GREG, ou serveur FTP */
/** 'greg-auto' : publication GREG périodique (#1328), sans toast de succès */
export type XmlExportTarget = 'file' | 'greg' | 'greg-auto' | { ftp: FtpPublishConfig };

interface UseExportProps {
  competition: Competition;
  showToast: ReturnType<typeof useToast>['showToast'];
  /** Matchs du tableau, joints au XML (phase de tableaux, #1328) */
  tableauMatches?: TableauMatchForXML[];
  /** Tableaux de classement (« toutes les places ») : une suite chacun (docs/adr/0046) */
  consolationBrackets?: XmlConsolationBracket<TableauMatchForXML>[];
  /** Score cible du tableau en cours (`ScoreMax` du XML, #1957) ; 0 ou absent : valeur par défaut */
  tableMaxScore?: number;
  /** Tireurs courants : statut / carton noir à jour pour le classement du XML (#1418) */
  fencers?: Fencer[];
  /** Arbitres courants : liste + affectations publiées sur GREG (#1328) */
  referees?: Referee[];
  /** Scission (ADR-0039) : tireurs des filles hors liste d'appel du XML (#2719) */
  splitHistory?: readonly SplitHistoryEntry[];
  /** Poules du tour courant : celles du XML quand l'appelant n'en donne pas (#1957) */
  currentPools?: Pool[];
  /** Tours de poules clos, le plus ancien en premier : un TourDePoules chacun (#1957) */
  poolHistory?: Pool[][];
  /** Tableaux arrêtés clos (ADR-0037) : leurs entrants, qualifiés du tour qui les précède (#1957) */
  stageHistory?: readonly TableauStageRecord[];
}

export const useExport = ({
  competition,
  showToast,
  tableauMatches,
  consolationBrackets,
  tableMaxScore,
  fencers,
  referees,
  splitHistory,
  currentPools,
  poolHistory,
  stageHistory,
}: UseExportProps) => {
  const poolTemplate = usePdfTemplateStore(s => s.templates.pool);
  const platform = usePlatform();
  const client = useBpmClient();

  // Helper pour télécharger un fichier
  const downloadFile = useCallback((content: string, filename: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, []);

  // Export liste de tireurs (TXT ou FFF)
  const exportFencersList = useCallback(
    async (fencers: Fencer[], format: 'txt' | 'fff') => {
      try {
        const isFFF = format === 'fff';
        const extension = isFFF ? 'fff' : 'txt';
        const filterName = isFFF ? 'Fichier FFE' : 'Fichier texte';

        const content = isFFF
          ? encodeFFFWin1252(exportFencersToFFF(competition, fencers))
          : exportFencersToTXT(fencers, competition.title);
        const saved = await platform.saveFile({
          title: `Exporter les tireurs (.${extension})`,
          suggestedName: exportFileName([fileLabel.fencers(), competition.title], extension),
          filters: [
            { name: filterName, extensions: [extension] },
            { name: 'Tous les fichiers', extensions: ['*'] },
          ],
          content,
        });
        if (saved) showToast(`Export ${extension.toUpperCase()} des tireurs réussi`, 'success');
      } catch (error) {
        logger.error(LogCategory.UI, 'Export fencers failed', error as Error);
        showToast('Export des tireurs échoué', 'error');
      }
    },
    [competition, platform, showToast]
  );

  // Export classement (CSV ou JSON)
  const exportRanking = useCallback(
    (ranking: PoolRanking[], format: 'csv' | 'json', isLaserSabre: boolean) => {
      try {
        let content = '';
        let filename = '';
        let mimeType = '';

        switch (format) {
          case 'csv': {
            const headers = [
              'Rg',
              'Nom',
              'Prénom',
              'Club',
              'V',
              'M',
              'V/M',
              'TD',
              'TR',
              'Statut',
              'Indice',
            ];
            if (isLaserSabre) headers.push('Quest', 'Q/M');

            const getStatusLabel = (status: FencerStatus) => {
              switch (status) {
                case FencerStatus.ABANDONED:
                  return 'MED';
                case FencerStatus.FORFAIT:
                  return 'F';
                case FencerStatus.EXCLUDED:
                  return 'X';
                default:
                  return '';
              }
            };

            const rows = ranking.map(r => [
              r.rank,
              r.fencer.lastName,
              r.fencer.firstName,
              r.fencer.club || '',
              r.victories,
              r.victories + r.defeats,
              ((r.victories / (r.victories + r.defeats)) * 100).toFixed(1) + '%',
              r.touchesScored,
              r.touchesReceived,
              getStatusLabel(r.fencer.status),
              r.index,
              ...(isLaserSabre ? [r.questPoints || '', formatQuestPerMatch(r)] : []),
            ]);

            content = [headers.join(';'), ...rows.map(r => r.join(';'))].join('\n');
            filename = exportFileName([fileLabel.ranking(), competition.title], 'csv');
            mimeType = 'text/csv';
            break;
          }
          case 'json':
            content = JSON.stringify(
              {
                competition: competition.title,
                date: competition.date,
                ranking,
              },
              null,
              2
            );
            filename = exportFileName([fileLabel.ranking(), competition.title], 'json');
            mimeType = 'application/json';
            break;
          default:
            showToast(`Format ${format} non supporté`, 'error');
            return;
        }

        downloadFile(content, filename, mimeType);
        showToast(`Export ${format.toUpperCase()} du classement réussi`, 'success');
      } catch (error) {
        logger.error(LogCategory.UI, 'Export ranking failed', error as Error);
        showToast(`Export ${format.toUpperCase()} échoué`, 'error');
      }
    },
    [competition.title, competition.date, downloadFile, showToast]
  );

  // Export résultats finaux (CSV ou JSON)
  const exportResults = useCallback(
    (finalResults: FinalResult[], format: 'csv' | 'json') => {
      try {
        let content = '';
        let filename = '';
        let mimeType = '';

        switch (format) {
          case 'csv': {
            const headers = ['Rang', 'Nom', 'Prénom', 'Club', 'Éliminé à'];
            const rows = finalResults.map(r => [
              r.rank,
              r.fencer.lastName,
              r.fencer.firstName,
              r.fencer.club || '',
              r.eliminatedAt || '',
            ]);

            content = [headers.join(';'), ...rows.map(r => r.join(';'))].join('\n');
            filename = exportFileName([fileLabel.results(), competition.title], 'csv');
            mimeType = 'text/csv';
            break;
          }
          case 'json':
            content = JSON.stringify(
              {
                competition: competition.title,
                date: competition.date,
                results: finalResults,
              },
              null,
              2
            );
            filename = exportFileName([fileLabel.results(), competition.title], 'json');
            mimeType = 'application/json';
            break;
          default:
            showToast(`Format ${format} non supporté`, 'error');
            return;
        }

        downloadFile(content, filename, mimeType);
        showToast(`Export ${format.toUpperCase()} des résultats réussi`, 'success');
      } catch (error) {
        logger.error(LogCategory.UI, 'Export results failed', error as Error);
        showToast(`Export ${format.toUpperCase()} échoué`, 'error');
      }
    },
    [competition.title, competition.date, downloadFile, showToast]
  );

  // Feuilles des poules choisies, pour la boîte d'impression (aperçu, impression, PDF, #2603) ;
  // pistes calculées sur toutes les poules du tour : une poule garde sa piste, seule ou non
  const buildPoolsPrintHTML = useCallback(
    async (
      pools: Pool[],
      currentPoolRound: number,
      remote?: PoolsRemoteInfo,
      roundPools: Pool[] = pools,
      /** Début annoncé de chaque poule (plan publié, docs/adr/0079 §9) : date et heure imprimées */
      announcedStarts?: Readonly<Record<string, string | null | undefined>>
    ) => {
      const { buildCombinedPoolsHTML } = await import('../../shared/utils/pdfExport/poolPdf');
      const logo = localStorage.getItem('bellepoule-logo') ?? undefined;
      return buildCombinedPoolsHTML(
        await withMatchCards(pools),
        `${competition.title} - Tour ${currentPoolRound}`,
        logo,
        poolTemplate,
        competition.title,
        buildStripQrs(roundPools, remote),
        currentPoolRound,
        announcedStarts
      );
    },
    [competition.title, poolTemplate]
  );

  // Nom du PDF des poules choisies (#2601)
  const poolsPdfFileName = useCallback(
    (pools: Pool[], currentPoolRound: number, total?: number) =>
      allPoolsFileName(competition.title, currentPoolRound, pools, total),
    [competition.title]
  );

  // Export HTML des résultats
  const exportResultsHTMLFormat = useCallback(
    (poolRanking: PoolRanking[], finalResults: FinalResult[]) => {
      try {
        const content = exportResultsHTML(competition, poolRanking, finalResults);
        const filename = exportFileName([fileLabel.results(), competition.title], 'html');
        downloadFile(content, filename, 'text/html');
        showToast('Export HTML des résultats réussi', 'success');
      } catch (error) {
        logger.error(LogCategory.UI, 'Export HTML failed', error as Error);
        showToast('Export HTML échoué', 'error');
      }
    },
    [competition, downloadFile, showToast]
  );

  // Export CSV Excel avec formules
  const exportRankingExcelCSV = useCallback(
    (poolRanking: PoolRanking[]) => {
      try {
        const content = exportRankingCSV(poolRanking, true);
        const filename = exportFileName([fileLabel.ranking(), 'Excel', competition.title], 'csv');
        downloadFile(content, filename, 'text/csv');
        showToast('Export CSV Excel réussi', 'success');
      } catch (error) {
        logger.error(LogCategory.UI, 'Export CSV Excel failed', error as Error);
        showToast('Export CSV Excel échoué', 'error');
      }
    },
    [competition.title, downloadFile, showToast]
  );

  // Export XML (fichier), profil ffe ou fie (docs/adr/0076) ; publication sur GREG (#1328) ou un
  // serveur distant (#1331) par le contrat, toujours au profil ffe : le moteur construit le XML
  // depuis la base et l'envoie (publishResults, ADR-0022)
  const exportResultsXML = useCallback(
    async (
      poolRanking: PoolRanking[],
      finalResults: FinalResult[],
      pools?: Pool[],
      target: XmlExportTarget = 'file',
      profile: XmlProfile = 'ffe'
    ) => {
      if (target !== 'file') {
        try {
          const result = await client.call('publishResults', {
            competitionId: competition.id,
            target: typeof target === 'object' ? { ftp: target.ftp } : 'greg',
          });
          if (result.target === 'ftp') showToast('Résultats envoyés sur le serveur FTP', 'success');
          else if (target !== 'greg-auto') showToast('Résultats envoyés à GREG', 'success');
        } catch (error) {
          logger.error(LogCategory.UI, 'Publication des résultats échouée', error as Error);
          showToast(error instanceof Error ? error.message : 'Publication échouée', 'error');
        }
        return;
      }
      try {
        const xml = exportResultsXMLFFE(
          competition,
          poolRanking,
          finalResults,
          pools ?? currentPools,
          withTableauMaxScore(tableauMatches, tableMaxScore),
          // Liste d'appel : sans les tireurs passés dans une branche (ADR-0039, #2719)
          fencers && fencersWithoutSplit(fencers, splitHistory ?? []),
          referees,
          consolationBrackets?.map(b => ({
            ...b,
            matches: withTableauMaxScore(b.matches, tableMaxScore) ?? b.matches,
          })),
          // Tous les tours de poules : tours clos avant le tour courant (#1957)
          {
            profile,
            previousPoolRounds: poolHistory,
            stageEntrantIds: tableauStageEntrantIds(stageHistory ?? []),
          }
        );
        const fie = profile === 'fie';
        // Enregistrement par la plateforme : contenu, jamais chemin (ADR-0021)
        const saved = await platform.saveFile({
          title: 'Exporter les résultats (.xml)',
          suggestedName: exportFileName(
            fie
              ? [fileLabel.results(), competition.title, 'FIE']
              : [fileLabel.results(), competition.title],
            'xml'
          ),
          filters: [
            { name: 'Fichier XML', extensions: ['xml'] },
            { name: 'Tous les fichiers', extensions: ['*'] },
          ],
          content: xml,
          mimeType: 'application/xml',
        });
        if (saved) showToast(`Export XML ${fie ? 'FIE' : 'FFE'} réussi`, 'success');
      } catch (error) {
        logger.error(LogCategory.UI, 'Export XML failed', error as Error);
        showToast('Export XML échoué', 'error');
      }
    },
    [
      client,
      competition,
      platform,
      showToast,
      tableauMatches,
      consolationBrackets,
      tableMaxScore,
      fencers,
      referees,
      splitHistory,
      currentPools,
      poolHistory,
      stageHistory,
    ]
  );

  // Export statistiques détaillées CSV
  const exportDetailedStats = useCallback(
    (pools: Pool[], poolRanking: PoolRanking[]) => {
      try {
        const content = exportDetailedStatsCSV(competition, pools, poolRanking);
        const filename = exportFileName([fileLabel.stats(), competition.title], 'csv');
        downloadFile(content, filename, 'text/csv');
        showToast('Export statistiques détaillées réussi', 'success');
      } catch (error) {
        logger.error(LogCategory.UI, 'Export stats failed', error as Error);
        showToast('Export statistiques échoué', 'error');
      }
    },
    [competition, downloadFile, showToast]
  );

  return {
    exportFencersList,
    exportRanking,
    exportResults,
    buildPoolsPrintHTML,
    poolsPdfFileName,
    downloadFile,
    exportResultsHTML: exportResultsHTMLFormat,
    exportRankingExcelCSV,
    exportResultsXML,
    exportDetailedStats,
  };
};

export default useExport;
