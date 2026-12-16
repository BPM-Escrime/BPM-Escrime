/**
 * BPM - Escrime - Centre d'export
 * Point d'entrée unique regroupant les exports jusque-là dispersés entre plusieurs vues
 * (poules, classement, résultats, tableau, export complet).
 * Licensed under GPL-3.0
 */

import React from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import Modal from '../common/Modal';
import { Fencer, Pool, PoolRanking } from '../../../shared/types';
import { FinalResult } from '../../../shared/domain/tableau/tableauTypes';
import type { FinalRankingEntry } from '../../../shared/domain/ranking/finalRanking';
import type { ExportResultRow } from '../../hooks/useExport';
import type { XmlExportTarget } from '../../hooks/useExport';
import type { XmlProfile } from '../../../shared/utils/multiFormatExport';
import FtpPublishForm from './FtpPublishForm';
import { Button } from '../common/Button';
import { useIsClientStation } from '../app/ClientConnectionControl';

interface ExportCenterModalProps {
  fencers: Fencer[];
  pools: Pool[];
  overallRanking: PoolRanking[];
  finalResults: FinalResult[];
  /**
   * Classement final complet (tableau, puis non-qualifiés, exclus au bas sans rang), comme
   * l'écran des résultats et le moteur : CSV, JSON et HTML des résultats (docs/adr/0043 F4d,
   * docs/adr/0083, #2823)
   */
  resultsRanking: FinalRankingEntry[];
  tableauMatchesCount: number;
  isLaserSabre: boolean;
  onClose: () => void;
  exportFencersList: (fencers: Fencer[], format: 'txt' | 'fff') => void | Promise<void>;
  /** Ouvre la boîte d'impression des feuilles de poule (#2603) */
  printPoolsPDF: () => void;
  exportRanking: (ranking: PoolRanking[], format: 'csv' | 'json', isLaserSabre: boolean) => void;
  exportRankingExcelCSV: (ranking: PoolRanking[]) => void;
  exportResults: (results: ExportResultRow[], format: 'csv' | 'json') => void;
  exportResultsHTML: (ranking: PoolRanking[], results: ExportResultRow[]) => void;
  /** XML des résultats construit par le moteur (getResultsXml, publishResults ; docs/adr/0076) */
  exportResultsXML: (
    target?: XmlExportTarget,
    /** Profil du fichier (docs/adr/0076) ; absent : ffe */
    profile?: XmlProfile
  ) => void | Promise<void>;
  exportDetailedStats: (pools: Pool[], ranking: PoolRanking[]) => void;
  onGoToTableau: () => void;
  onGoToResults: () => void;
  /** Sauvegarde .bpm de la compétition dans son état actuel (#1117) */
  onExportCompetition?: () => void;
}

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="export-center-modal-1">
    <h3 className="export-center-modal-2">{title}</h3>
    <div className="export-center-modal-3">{children}</div>
  </div>
);

const ExportCenterModal: React.FC<ExportCenterModalProps> = ({
  fencers,
  pools,
  overallRanking,
  finalResults,
  resultsRanking,
  tableauMatchesCount,
  isLaserSabre,
  onClose,
  exportFencersList,
  printPoolsPDF,
  exportRanking,
  exportRankingExcelCSV,
  exportResults,
  exportResultsHTML,
  exportResultsXML,
  exportDetailedStats,
  onGoToTableau,
  onGoToResults,
  onExportCompetition,
}) => {
  const { t } = useTranslation();
  // Poste client : GREG et FTP partent du poste serveur, qui a l'épreuve (#2721) ; inactifs
  // tant que l'état de connexion n'est pas connu (rien n'est envoyé de la base locale)
  const clientStation = useIsClientStation() !== false;
  const serverOnly = clientStation ? t('client.publish_on_server') : undefined;
  return (
    <Modal
      title={t('exportCenter.title')}
      onClose={onClose}
      size="md"
      elevated
      scroll
      footer={
        <>
          <Button type="button" variant="primary" onClick={onClose}>
            {t('actions.close')}
          </Button>
        </>
      }
    >
      <p role="note" className="privacy-note">
        {t('privacy.export_warning')}
      </p>
      {onExportCompetition && (
        <Section title={t('competition.export_section')}>
          {/* Poste client (#2725) : .bpm de l'épreuve enregistré par le poste serveur */}
          <Button
            disabledReason={clientStation ? t('client.server_only') : undefined}
            onClick={onExportCompetition}
          >
            {t('competition.save_progress_bpm')}
          </Button>
        </Section>
      )}

      {fencers.length > 0 && (
        <Section title={t('exportCenter.fencers')}>
          <Button onClick={() => exportFencersList(fencers, 'txt')}>
            {t('exportCenter.list_txt')}
          </Button>
          <Button onClick={() => exportFencersList(fencers, 'fff')}>
            {t('exportCenter.list_fff')}
          </Button>
        </Section>
      )}

      {pools.length > 0 && (
        <Section title={t('exportCenter.pools')}>
          <Button onClick={printPoolsPDF}>{t('exportCenter.print')}</Button>
        </Section>
      )}

      {tableauMatchesCount > 0 && (
        <Section title={t('exportCenter.tableau')}>
          <Button onClick={onGoToTableau}>{t('exportCenter.go_tableau')}</Button>
        </Section>
      )}

      {overallRanking.length > 0 && (
        <Section title={t('exportCenter.ranking')}>
          <Button onClick={() => exportRanking(overallRanking, 'csv', isLaserSabre)}>CSV</Button>
          <Button onClick={() => exportRankingExcelCSV(overallRanking)}>
            {t('exportCenter.csv_excel')}
          </Button>
          <Button onClick={() => exportRanking(overallRanking, 'json', isLaserSabre)}>JSON</Button>
        </Section>
      )}

      {finalResults.length > 0 && (
        <Section title={t('exportCenter.final_results')}>
          <Button onClick={() => exportResults(resultsRanking, 'csv')}>CSV</Button>
          <Button onClick={() => exportResults(resultsRanking, 'json')}>JSON</Button>
          <Button onClick={() => exportResultsHTML(overallRanking, resultsRanking)}>HTML</Button>
          <Button onClick={() => exportResultsXML()}>XML FFE</Button>
          <Button onClick={() => exportResultsXML('file', 'fie')}>
            {t('results.export_xml_fie')}
          </Button>
          <Button disabledReason={serverOnly} onClick={() => exportResultsXML('greg')}>
            {t('exportCenter.publish_greg')}
          </Button>
        </Section>
      )}

      {finalResults.length > 0 && (
        <Section title={t('exportCenter.ftp_section')}>
          {clientStation ? (
            <p role="note" className="privacy-note">
              {serverOnly}
            </p>
          ) : (
            <FtpPublishForm onPublish={config => exportResultsXML({ ftp: config })} />
          )}
        </Section>
      )}

      {pools.length > 0 && overallRanking.length > 0 && (
        <Section title={t('exportCenter.stats')}>
          <Button onClick={() => exportDetailedStats(pools, overallRanking)}>
            {t('exportCenter.stats_csv')}
          </Button>
        </Section>
      )}

      {finalResults.length > 0 && (
        <Section title={t('exportCenter.full')}>
          <Button onClick={onGoToResults}>{t('exportCenter.go_results')}</Button>
        </Section>
      )}

      {fencers.length === 0 && pools.length === 0 && (
        <p className="export-center-modal-4">{t('exportCenter.empty')}</p>
      )}
    </Modal>
  );
};

export default React.memo(ExportCenterModal);
