/**
 * BPM - Escrime - Results View Component
 * Final competition results display
 * Licensed under GPL-3.0
 */

import { epreuveTagOf } from '../../shared/utils/epreuveTag';
import React from 'react';
import { Fencer, PoolRanking, Competition, FencerStatus } from '../../shared/types';
import type { Pool } from '../../shared/types';
import { useToast } from './Toast';
import { exportBlackCardReport, isBlackCardExclusion } from '../services/blackCardReport';
import { useTranslation } from '../hooks/useTranslation';
import {
  exportResultsXMLFFE,
  withTableauMaxScore,
  type XmlProfile,
} from '../../shared/utils/multiFormatExport';
import {
  encodeFFFWin1252,
  exportFilteredResultsToFFF,
  exportResultsToFFF,
  hasFFFResults,
} from '../../shared/utils/fencerExport';
// pdfExport (jsPDF) chargé à la demande pour alléger le bundle initial
import type { TableauMatchForPDF, FinalResultForPDF } from '../../shared/utils/pdfExport';
import { statusCode, finalRankLabel } from '../../shared/utils/forfeit';
import { usePdfTemplateStore } from '../../features/pdfTemplates/hooks/usePdfTemplateStore';
import type { ConsolationBracket, TableauMatch } from '../../shared/domain/tableau/tableauTypes';
import BookSectionsModal from './BookSectionsModal';
import type { BookSectionKind } from '../../shared/utils/pdfExport/bookToc';
import { Medal, Printer, Trophy, Upload } from 'lucide-react';
import { RankMedal } from './common/RankMedal';
import { Icon } from './common/Icon';
import { isBlackCardExcluded } from '../../shared/domain/fencers/fencerStatus';
import { useBpmClient } from '../api/BpmClientContext';
import {
  loadExportFencers,
  loadExportPoolSignatures,
  loadExportState,
  loadExportTableauSignatures,
} from './results/resultsExportData';
import type { SplitHistoryEntry } from '../../shared/domain/formula/splitPlan';
import {
  entryOf,
  rankingFiltersOf,
  formulaOf,
  readableFormulaOf,
} from '../../shared/domain/formula/formulaV2';
import { DEFAULT_TEAM_LEVELS } from '../../shared/domain/fencers/teamEntry';
import { finalRanking } from '../../shared/domain/ranking/finalRanking';
import { poolRankingOrigin, rankingOrigin } from '../../shared/domain/ranking/rankingOrigin';
import RankingOriginNote from './results/RankingOriginNote';
import {
  allowedRankingFilterKeys,
  filterRanking,
  isRankingFilterEmpty,
  restrictRankingFilter,
  subjectOfFencer,
  type RankingFilter,
} from '../../shared/domain/ranking/rankingFilters';
import RankingFilterBar from './results/RankingFilterBar';
import PlateRankingPanel from './results/PlateRankingPanel';
import { rankingFilterLabels, rankingFilterOptions } from './results/rankingFilterOptions';
import { exportFileName } from '../../shared/utils/fileNames';
import { fileLabel } from '../../shared/utils/pdfExport/fileLabels';
import type { AnnouncedSchedule } from '../../shared/types/eventDay';

// Bloc « Branches » chargé à la demande (épreuve scindée seulement, budget du bundle)
const SplitBranchesPanel = React.lazy(() =>
  import('./results/SplitBranchesPanel').then(m => ({ default: m.SplitBranchesPanel }))
);

interface FinalResult {
  rank: number;
  fencer: Fencer;
  eliminatedAt?: string; // "Finale", "Demi-finale", etc.
}

interface ResultsViewProps {
  competition: Competition;
  poolRanking: PoolRanking[];
  finalResults: FinalResult[];
  /** Éliminés d'un tableau arrêté (docs/adr/0037) : « Tableau de N » au lieu de « Poules » */
  stageEliminatedAt?: Map<string, string>;
  fencers?: Fencer[];
  pools?: Pool[];
  /**
   * Tours de poules un par un, le tour courant en dernier : un TourDePoules chacun dans le XML
   * (#1957). Absent : `pools`, un seul tour
   */
  poolRounds?: Pool[][];
  /** Entrants des tableaux arrêtés clos : qualifiés du tour qui les précède (XML, #1957) */
  stageEntrantIds?: readonly string[];
  tableauMatches?: TableauMatch[];
  /**
   * Tableau de l'export XML (`xmlTableauMatches`, ADR-0076 décision 6) : sans le tableau arrêté
   * clos qui précède le dernier tour de poules. Absent : `tableauMatches`
   */
  xmlTableauMatches?: TableauMatch[];
  consolationBrackets?: ConsolationBracket[];
  /** Classement de la consolante, à part du classement officiel (docs/adr/0078) */
  plateRanking?: FinalResult[];
  /**
   * Tableaux arrêtés clos à côté du tableau des résultats (tableau préliminaire suivi d'un
   * tableau, ADR-0037 amendée le 2026-11-29) : repris par le livret et les PDF des tableaux
   */
  closedTableaux?: Array<{ id: string; name: string; matches: TableauMatch[] }>;
  isLaserSabre?: boolean;
  /** Score cible du tableau en cours (`ScoreMax` du XML, #1957) ; 0 ou absent : valeur par défaut */
  tableMaxScore?: number;
  /** Tireurs triés/filtrés tels qu'affichés dans l'appel */
  appelFencers?: Fencer[];
  /** Appel figé de chaque tour de poules terminé (#1051) */
  appelHistory?: Fencer[][];
  /** Colonnes visibles telles que configurées dans l'appel */
  appelVisibleColumns?: string[];
  /** Épreuve scindée (docs/adr/0039) : branches parties en compétitions filles */
  splitBranches?: readonly SplitHistoryEntry[];
  /** Ouvre une compétition fille */
  onOpenCompetition?: (competitionId: string) => void;
  /**
   * Horaire annoncé (dernière version publiée du plan, docs/adr/0079 §9, #2813) : heure imprimée
   * dans le PDF complet ; null ou absent : case blanche
   */
  announcedSchedule?: AnnouncedSchedule | null;
  /** Poules du tour courant, celles des blocs de poule du plan (docs/adr/0079 §9) */
  announcedPools?: ReadonlyArray<{ id: string; number: number }>;
}

// ─── Static style constants ───────────────────────────────────────────────────

const RV_STYLES = {
  wrapper: { padding: '2rem', maxWidth: '900px', margin: '0 auto' } satisfies React.CSSProperties,
  champHeader: {
    textAlign: 'center' as const,
    padding: '2rem',
    background: 'var(--color-champion-bg)',
    borderRadius: '12px',
    marginBottom: '2rem',
    color: 'var(--color-champion-text)',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
  } satisfies React.CSSProperties,
  champTrophy: { fontSize: '4rem', marginBottom: '0.5rem' } satisfies React.CSSProperties,
  champTitle: { fontSize: '1.5rem', marginBottom: '0.5rem' } satisfies React.CSSProperties,
  champName: { fontSize: '2rem', fontWeight: '700' } satisfies React.CSSProperties,
  champClub: { marginTop: '0.5rem' } satisfies React.CSSProperties,
  podiumRow: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'flex-end',
    gap: '1rem',
    marginBottom: '2rem',
    padding: '1rem',
  } satisfies React.CSSProperties,
  podium2: {
    textAlign: 'center' as const,
    background: 'var(--color-silver-bg)',
    padding: '1rem',
    borderRadius: '8px 8px 0 0',
    minWidth: '150px',
    height: '120px',
    display: 'flex',
    flexDirection: 'column' as const,
    justifyContent: 'flex-end' as const,
  } satisfies React.CSSProperties,
  podium2Medal: { fontSize: '2rem' } satisfies React.CSSProperties,
  podium2Name: { fontWeight: '600', fontSize: '0.875rem' } satisfies React.CSSProperties,
  podium2Place: {
    fontSize: '0.75rem',
    color: 'var(--color-text-light)',
  } satisfies React.CSSProperties,
  podium1: {
    textAlign: 'center' as const,
    background: 'var(--color-gold-bg)',
    padding: '1rem',
    borderRadius: '8px 8px 0 0',
    minWidth: '150px',
    height: '160px',
    display: 'flex',
    flexDirection: 'column' as const,
    justifyContent: 'flex-end' as const,
    border: '2px solid var(--color-gold-border)',
  } satisfies React.CSSProperties,
  podium1Medal: { fontSize: '2.5rem' } satisfies React.CSSProperties,
  podium1Name: { fontWeight: '700', fontSize: '1rem' } satisfies React.CSSProperties,
  podium1Place: {
    fontSize: '0.875rem',
    color: 'var(--color-gold-text)',
  } satisfies React.CSSProperties,
  podium3: {
    textAlign: 'center' as const,
    background: 'var(--color-bronze-bg)',
    padding: '1rem',
    borderRadius: '8px 8px 0 0',
    minWidth: '150px',
    height: '100px',
    display: 'flex',
    flexDirection: 'column' as const,
    justifyContent: 'flex-end' as const,
  } satisfies React.CSSProperties,
  podium3Medal: { fontSize: '1.5rem' } satisfies React.CSSProperties,
  podium3Name: { fontWeight: '600', fontSize: '0.875rem' } satisfies React.CSSProperties,
  podium3Place: {
    fontSize: '0.75rem',
    color: 'var(--color-text-light)',
  } satisfies React.CSSProperties,
  // Carte blanche ; bleu-gris en thème sombre (#1114)
  tableWrapper: {
    background: 'var(--color-raised)',
    color: 'var(--color-text)',
    borderRadius: '8px',
    boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1)',
    overflow: 'hidden',
  } satisfies React.CSSProperties,
  tableHeader: {
    padding: '1rem',
    background: 'var(--color-surface-2)',
    borderBottom: '1px solid var(--color-border)',
    fontWeight: '600',
  } satisfies React.CSSProperties,
  table: {
    width: '100%',
    borderCollapse: 'collapse' as const,
    color: 'var(--color-text)',
  } satisfies React.CSSProperties,
  thead: {
    background: 'var(--color-surface-2)',
    borderBottom: '2px solid var(--color-border)',
  } satisfies React.CSSProperties,
  thRank: {
    padding: '0.75rem',
    textAlign: 'left' as const,
    width: '60px',
  } satisfies React.CSSProperties,
  thLeft: { padding: '0.75rem', textAlign: 'left' as const } satisfies React.CSSProperties,
  thCenter: { padding: '0.75rem', textAlign: 'center' as const } satisfies React.CSSProperties,
  tdPad: { padding: '0.75rem' } satisfies React.CSSProperties,
  tdMedalSpan: { marginRight: '0.5rem' } satisfies React.CSSProperties,
  blackCard: {
    display: 'inline-block',
    width: '0.7em',
    height: '1em',
    marginLeft: '0.5rem',
    background: '#000',
    borderRadius: '2px',
    verticalAlign: '-0.1em',
    boxShadow: '0 0 0 1px #6b7280',
  } satisfies React.CSSProperties,
  tdClub: { padding: '0.75rem', color: 'var(--color-text-light)' } satisfies React.CSSProperties,
  tdElim: {
    padding: '0.75rem',
    textAlign: 'center' as const,
    color: 'var(--color-text-light)',
  } satisfies React.CSSProperties,
  exportRow: {
    display: 'flex',
    gap: '1rem',
    justifyContent: 'center',
    marginTop: '2rem',
    flexWrap: 'wrap' as const,
  } satisfies React.CSSProperties,
  btnPrint: {
    padding: '0.75rem 1.5rem',
    background: 'var(--color-primary)',
    color: 'white',
    border: 'none',
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: '0.875rem',
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  } satisfies React.CSSProperties,
  btnCopy: {
    padding: '0.75rem 1.5rem',
    background: '#047857', // blanc ≥ 4,5:1 (#2471)
    color: 'white',
    border: 'none',
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: '0.875rem',
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  } satisfies React.CSSProperties,
  btnExport: {
    padding: '0.75rem 1.5rem',
    background: '#166534',
    color: 'white',
    border: 'none',
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: '0.875rem',
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
  } satisfies React.CSSProperties,
  dropdownWrap: {
    position: 'relative' as const,
  } satisfies React.CSSProperties,
  dropdownMenu: {
    position: 'absolute' as const,
    bottom: 'calc(100% + 4px)',
    left: 0,
    minWidth: '100%',
    background: 'var(--color-surface, white)',
    border: '1px solid var(--color-border)',
    borderRadius: '6px',
    boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
    zIndex: 100,
    overflow: 'hidden',
  } satisfies React.CSSProperties,
  dropdownItem: {
    display: 'block',
    width: '100%',
    padding: '0.6rem 1rem',
    background: 'transparent',
    color: 'var(--color-text)',
    border: 'none',
    textAlign: 'left' as const,
    cursor: 'pointer',
    fontSize: '0.875rem',
    whiteSpace: 'nowrap' as const,
  } satisfies React.CSSProperties,
  legend: {
    textAlign: 'center' as const,
    marginTop: '1.5rem',
    fontSize: '0.875rem',
    color: 'var(--color-text-light)',
  } satisfies React.CSSProperties,
  spinner: {
    display: 'inline-block',
    width: '14px',
    height: '14px',
    border: '2px solid rgba(255,255,255,0.4)',
    borderTopColor: 'white',
    borderRadius: '50%',
    animation: 'rv-spin 0.7s linear infinite',
  } satisfies React.CSSProperties,
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(15,23,42,0.55)',
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    justifyContent: 'center',
    gap: '1rem',
    zIndex: 9999,
  } satisfies React.CSSProperties,
  overlaySpinner: {
    width: '48px',
    height: '48px',
    border: '5px solid rgba(255,255,255,0.3)',
    borderTopColor: '#fbbf24',
    borderRadius: '50%',
    animation: 'rv-spin 0.8s linear infinite',
  } satisfies React.CSSProperties,
  overlayText: {
    color: 'white',
    fontSize: '1.1rem',
    fontWeight: 600,
  } satisfies React.CSSProperties,
} satisfies Record<string, React.CSSProperties>;

const ResultsView: React.FC<ResultsViewProps> = ({
  competition,
  poolRanking,
  finalResults,
  stageEliminatedAt,
  fencers,
  pools,
  poolRounds,
  stageEntrantIds,
  tableauMatches,
  xmlTableauMatches,
  consolationBrackets,
  plateRanking = [],
  closedTableaux,
  isLaserSabre,
  tableMaxScore,
  appelFencers,
  appelHistory,
  appelVisibleColumns,
  splitBranches,
  onOpenCompetition,
  announcedSchedule = null,
  announcedPools,
}) => {
  const { showToast } = useToast();
  const client = useBpmClient();
  const { t } = useTranslation();
  const rankingTemplate = usePdfTemplateStore(s => s.templates.ranking);
  const poolTemplate = usePdfTemplateStore(s => s.templates.pool);
  const tableauTemplate = usePdfTemplateStore(s => s.templates.tableau);
  const [isExportingFull, setIsExportingFull] = React.useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = React.useState(false);
  const [isBookModalOpen, setIsBookModalOpen] = React.useState(false);
  const exportMenuRef = React.useRef<HTMLDivElement>(null);
  const [filterValues, setFilterValues] = React.useState<RankingFilter>({});

  React.useEffect(() => {
    if (!isExportMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setIsExportMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsExportMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [isExportMenuOpen]);

  const getRowStyle = (rank: number | null): React.CSSProperties => {
    if (rank === 1) return { background: 'var(--color-gold-bg)', fontWeight: '600' };
    if (rank === 2) return { background: 'var(--color-silver-bg)', fontWeight: '500' };
    if (rank === 3) return { background: 'var(--color-bronze-bg)', fontWeight: '500' };
    return {};
  };

  // Les résultats figent un instantané du tireur : on rafraîchit statut/exclusion
  // depuis la liste courante (ex. carton noir reçu après le calcul du classement).
  const fencerById = new Map((fencers ?? []).map(f => [f.id, f]));
  const freshFencer = (f: Fencer): Fencer => {
    const live = fencerById.get(f.id);
    return live ? { ...f, status: live.status, exclusionReason: live.exclusionReason } : f;
  };

  // Classement final complet (domaine, docs/adr/0043 F4d) : XML, FFF et livre complet le gardent
  const fullResults = finalRanking({
    finalResults,
    poolRanking,
    stageEliminatedAt,
    refresh: freshFencer,
  });

  // Origine du classement tirée de la formule (#2740) : encadré, PDF, impression et livret
  const origin = rankingOrigin({
    // Formule enregistrée, sinon décodée des réglages d'une épreuve plus ancienne
    formula: formulaOf(competition),
    isLaserSabre: !!isLaserSabre,
    hasExcluded: fullResults.some(r => r.fencer.status === FencerStatus.EXCLUDED),
  });

  // Classement filtré (réglage `rankingFilters` de la formule, plus le sexe d'une épreuve mixte,
  // comme l'export du moteur) : affichage, CSV, PDF, impression, FFF filtré (ADR-0043 F4d, #2734)
  const filterKeys = allowedRankingFilterKeys(
    rankingFiltersOf(readableFormulaOf(competition.settings)),
    competition.gender
  );
  const subjectOf = (r: { fencer: Fencer }) =>
    subjectOfFencer(fencerById.get(r.fencer.id) ?? r.fencer);
  const filter = restrictRankingFilter(filterValues, filterKeys);
  const resultsToDisplay = filterRanking(fullResults, subjectOf, filter);
  const entry = entryOf(readableFormulaOf(competition.settings));
  const levels = entry.kind === 'team' ? entry.levels : DEFAULT_TEAM_LEVELS;
  const filterOptions = rankingFilterOptions(fullResults.map(subjectOf), levels, t);
  // Sous-titre des PDF : critères retenus, ex. « Résultats — Épreuve — Féminin · HANDI »
  const filterSuffix = rankingFilterLabels(filter, levels, t).join(' · ');
  const pdfTitle = `Résultats — ${competition.title}${filterSuffix ? ` — ${filterSuffix}` : ''}`;

  // Export CSV
  const exportCSV = () => {
    const headers = ['Rang', 'Nom', 'Prénom', 'Club', 'Statut', 'Éliminé à'];

    const getStatusLabel = (fencer: Fencer) => {
      if (isBlackCardExcluded(fencer)) return 'X (carton noir)';
      return statusCode(fencer.status);
    };

    const rows = resultsToDisplay.map(r => {
      return [
        finalRankLabel(r.rank, r.fencer, r.eliminatedAt),
        r.fencer.lastName,
        r.fencer.firstName,
        r.fencer.club || '',
        getStatusLabel(r.fencer),
        r.eliminatedAt || '',
      ];
    });

    const csv = [headers.join(';'), ...rows.map(r => r.join(';'))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = exportFileName([fileLabel.results(), competition.title], 'csv');
    link.click();
    showToast('Export CSV réussi !', 'success');
  };

  // Rapport d'exclusion pré-rempli pour la FFE (carton noir, annexe 14, #1829)
  const hasBlackCard = (fencers ?? []).some(isBlackCardExclusion);
  const exportBlackCardReportPdf = async () => {
    try {
      await exportBlackCardReport(competition, fencers ?? [], pools ?? [], [
        ...(closedTableaux ?? []).flatMap(b => b.matches),
        ...(tableauMatches ?? []),
      ]);
    } catch (e) {
      showToast((e as Error).message, 'error');
    }
  };

  // Export PDF
  const exportPDF = async () => {
    try {
      const logo = localStorage.getItem('bellepoule-logo') ?? undefined;
      const { exportResultsToPDF } = await import('../../shared/utils/pdfExport');
      await exportResultsToPDF(
        resultsToDisplay,
        pdfTitle,
        logo,
        rankingTemplate,
        competition.title,
        origin
      );
    } catch (e) {
      showToast((e as Error).message, 'error');
    }
  };

  // PDF « Consolante » (docs/adr/0078) : son classement, à part du classement officiel
  const exportPlatePDF = async () => {
    try {
      const logo = localStorage.getItem('bellepoule-logo') ?? undefined;
      const { exportResultsToPDF } = await import('../../shared/utils/pdfExport');
      const plateTitle = t('plate.ranking_title');
      await exportResultsToPDF(
        plateRanking,
        `${plateTitle} — ${competition.title}`,
        logo,
        rankingTemplate,
        `${competition.title} ${t('plate.title')}`
      );
    } catch (e) {
      showToast((e as Error).message, 'error');
    }
  };

  // Impression : boîte d'impression intégrée avec aperçu (#1214)
  const printResults = async () => {
    try {
      const logo = localStorage.getItem('bellepoule-logo') ?? undefined;
      const { printResultsHTML } = await import('../../shared/utils/pdfExport');
      await printResultsHTML(resultsToDisplay, pdfTitle, logo, rankingTemplate, origin);
    } catch (e) {
      showToast((e as Error).message, 'error');
    }
  };

  // Export XML, profil ffe ou fie (docs/adr/0076)
  const exportXML = (profile: XmlProfile = 'ffe') => {
    // Tours de poules (#1957) : le tour courant, et les tours clos avant lui
    const rounds = poolRounds ?? (pools ? [pools] : []);
    const xmlContent = exportResultsXMLFFE(
      competition,
      poolRanking,
      fullResults.map(r => ({
        rank: r.rank,
        fencer: r.fencer,
        eliminatedAt: r.eliminatedAt,
      })),
      rounds[rounds.length - 1],
      withTableauMaxScore(xmlTableauMatches ?? tableauMatches, tableMaxScore),
      undefined,
      undefined,
      // Tableaux de classement : une suite chacun (docs/adr/0046)
      consolationBrackets?.map(b => ({
        ...b,
        matches: withTableauMaxScore(b.matches, tableMaxScore) ?? b.matches,
      })),
      { profile, previousPoolRounds: rounds.slice(0, -1), stageEntrantIds }
    );

    const blob = new Blob([xmlContent], { type: 'application/xml' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = exportFileName(
      profile === 'fie'
        ? [fileLabel.results(), competition.title, 'FIE']
        : [fileLabel.results(), competition.title],
      'xml'
    );
    link.click();
    showToast('Export XML réussi !', 'success');
  };

  // Export FFF des résultats finaux (fin de compétition, forme de l'export Engarde)
  const exportFFF = () => {
    const content = exportResultsToFFF(
      competition,
      fullResults.map(r => ({ rank: r.rank, fencer: r.fencer, eliminatedAt: r.eliminatedAt }))
    );
    const blob = new Blob([encodeFFFWin1252(content) as BlobPart], {
      type: 'text/plain;charset=windows-1252',
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = exportFileName([fileLabel.results(), competition.title], 'fff');
    link.click();
    showToast('Export FFF réussi !', 'success');
  };

  // FFF du classement filtré : entrée distincte du FFF complet, même construction que le moteur
  // (docs/adr/0043, F4d, #2734)
  const filterActive = !isRankingFilterEmpty(filter);
  const filteredFFFAvailable = filterActive && hasFFFResults(resultsToDisplay);
  const exportFilteredFFF = () => {
    const content = exportFilteredResultsToFFF(
      competition,
      resultsToDisplay.map(r => ({ rank: r.rank, fencer: r.fencer, eliminatedAt: r.eliminatedAt })),
      filter
    );
    const blob = new Blob([encodeFFFWin1252(content) as BlobPart], {
      type: 'text/plain;charset=windows-1252',
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = exportFileName(
      [fileLabel.results(), competition.title, ...rankingFilterLabels(filter, levels, t)],
      'fff'
    );
    link.click();
    showToast('Export FFF réussi !', 'success');
  };

  // Livret et PDF des tableaux : tableaux clos d'abord, puis tableaux de classement (ADR-0037)
  const bookBrackets: Array<{ id: string; name: string; matches: TableauMatch[] }> = [
    ...(closedTableaux ?? []),
    ...(consolationBrackets ?? []),
  ];

  const exportFullPDF = async (sectionOrder?: BookSectionKind[]) => {
    setIsExportingFull(true);
    try {
      // Données absentes de la vue relues par le contrat (#1981), chaque lecture isolée
      const effectiveFencers =
        appelFencers && appelFencers.length > 0
          ? appelFencers
          : fencers && fencers.length > 0
            ? fencers
            : await loadExportFencers(client, competition.id);

      const needState =
        !(tableauMatches && tableauMatches.length > 0) || !((pools?.length ?? 0) > 0);
      const state = needState
        ? await loadExportState(client, competition.id)
        : { pools: [], tableauMatches: [] };
      const effectiveTableauMatches =
        tableauMatches && tableauMatches.length > 0 ? tableauMatches : state.tableauMatches;
      const effectivePools: Pool[] = pools && pools.length > 0 ? pools : state.pools;

      const poolSignatures = await loadExportPoolSignatures(client, effectivePools);
      const allTableauMatches = [
        ...(effectiveTableauMatches as TableauMatchForPDF[]),
        ...bookBrackets.flatMap(b => b.matches as TableauMatchForPDF[]),
      ];
      const tableauSignatures = await loadExportTableauSignatures(
        client,
        allTableauMatches as unknown as TableauMatch[]
      );

      const { exportFullCompetitionPDF } = await import('../../shared/utils/pdfExport');
      await exportFullCompetitionPDF({
        // Date, lieu, organisateur et horaires sur la page de garde
        coverInfo: competition,
        fencers: effectiveFencers,
        appelHistory,
        appelVisibleColumns,
        pools: effectivePools,
        overallRanking: poolRanking,
        // Classement général des poules : tous les tours de la formule (#2746)
        overallRankingOrigin: poolRankingOrigin({
          formula: formulaOf(competition),
          isLaserSabre: !!isLaserSabre,
        }),
        tableauMatches: effectiveTableauMatches as TableauMatchForPDF[],
        consolationBrackets: bookBrackets.map(b => ({
          id: b.id,
          name: b.name,
          matches: b.matches as TableauMatchForPDF[],
        })),
        finalResults: fullResults as FinalResultForPDF[],
        finalResultsOrigin: origin,
        competitionTitle: competition.title,
        epreuveTag: epreuveTagOf(competition.category, competition.gender),
        isLaserSabre,
        template: rankingTemplate,
        poolSignatures,
        tableauSignatures,
        sectionOrder,
        announcedSchedule,
        announcedPools,
      });
    } catch (e) {
      showToast((e as Error).message, 'error');
    } finally {
      setIsExportingFull(false);
    }
  };

  const exportNoSignaturePDF = async () => {
    setIsExportingFull(true);
    try {
      const needState =
        !(tableauMatches && tableauMatches.length > 0) || !((pools?.length ?? 0) > 0);
      const state = needState
        ? await loadExportState(client, competition.id)
        : { pools: [], tableauMatches: [] };
      const effectiveTableauMatches =
        tableauMatches && tableauMatches.length > 0 ? tableauMatches : state.tableauMatches;
      const effectivePools: Pool[] = pools && pools.length > 0 ? pools : state.pools;

      const { exportPoolsAndTableauxNoSignaturePDF } = await import('../../shared/utils/pdfExport');
      await exportPoolsAndTableauxNoSignaturePDF({
        pools: effectivePools,
        tableauMatches: effectiveTableauMatches as TableauMatchForPDF[],
        consolationBrackets: bookBrackets.map(b => ({
          id: b.id,
          name: b.name,
          matches: b.matches as TableauMatchForPDF[],
        })),
        competitionTitle: competition.title,
        epreuveTag: epreuveTagOf(competition.category, competition.gender),
        poolTemplate,
        tableauTemplate,
        announcedSchedule,
        announcedPools,
      });
    } catch (e) {
      showToast((e as Error).message, 'error');
    } finally {
      setIsExportingFull(false);
    }
  };

  // Épreuve scindée (ADR-0039) : bloc « Branches ». Toutes les branches parties (pas de
  // résultats finals) : vainqueurs dans les filles, ni champion ni podium ici
  const split = (splitBranches?.length ?? 0) > 0;
  const noWinnerHere = split && finalResults.length === 0;
  const champion = noWinnerHere ? undefined : fullResults.find(r => r.rank === 1);

  return (
    <div style={RV_STYLES.wrapper}>
      {isExportingFull && (
        <div style={RV_STYLES.overlay}>
          <div style={RV_STYLES.overlaySpinner} />
          <div style={RV_STYLES.overlayText}>{t('resultsView.generating_pdf')}</div>
        </div>
      )}
      {split && (
        <React.Suspense fallback={null}>
          <SplitBranchesPanel branches={splitBranches!} onOpenCompetition={onOpenCompetition} />
        </React.Suspense>
      )}
      {/* En-tête avec le champion */}
      {champion && (
        <div style={RV_STYLES.champHeader}>
          <div style={RV_STYLES.champTrophy}>
            <Icon icon={Trophy} />
          </div>
          <h1 style={RV_STYLES.champTitle}>{t('resultsView.champion')}</h1>
          <div style={RV_STYLES.champName}>
            {champion.fencer.firstName} {champion.fencer.lastName}
          </div>
          {champion.fencer.club && <div style={RV_STYLES.champClub}>{champion.fencer.club}</div>}
        </div>
      )}

      {/* Podium visuel */}
      {!noWinnerHere && (
        <div style={RV_STYLES.podiumRow}>
          {/* 2ème place */}
          {fullResults[1] && (
            <div style={RV_STYLES.podium2}>
              <div style={RV_STYLES.podium2Medal}>
                <Icon icon={Medal} className="medal-silver" />
              </div>
              <div style={RV_STYLES.podium2Name}>{fullResults[1].fencer.lastName}</div>
              <div style={RV_STYLES.podium2Place}>{t('resultsView.second')}</div>
            </div>
          )}

          {/* 1ère place */}
          {fullResults[0] && (
            <div style={RV_STYLES.podium1}>
              <div style={RV_STYLES.podium1Medal}>
                <Icon icon={Medal} className="medal-gold" />
              </div>
              <div style={RV_STYLES.podium1Name}>{fullResults[0].fencer.lastName}</div>
              <div style={RV_STYLES.podium1Place}>{t('resultsView.first')}</div>
            </div>
          )}

          {/* 3ème place */}
          {fullResults[2] && (
            <div style={RV_STYLES.podium3}>
              <div style={RV_STYLES.podium3Medal}>
                <Icon icon={Medal} className="medal-bronze" />
              </div>
              <div style={RV_STYLES.podium3Name}>{fullResults[2].fencer.lastName}</div>
              <div style={RV_STYLES.podium3Place}>{t('resultsView.third')}</div>
            </div>
          )}
        </div>
      )}

      {/* Tableau complet des résultats : masqué si l'épreuve scindée ne classe personne */}
      {!(split && fullResults.length === 0) && filterKeys.length > 0 && (
        <RankingFilterBar
          keys={filterKeys}
          value={filter}
          onChange={setFilterValues}
          options={filterOptions}
        />
      )}
      {!(split && fullResults.length === 0) && (
        <div style={RV_STYLES.tableWrapper}>
          <div style={RV_STYLES.tableHeader}>
            {t('resultsView.final_title', { n: resultsToDisplay.length })}
          </div>

          <table style={RV_STYLES.table}>
            <thead>
              <tr style={RV_STYLES.thead}>
                <th scope="col" style={RV_STYLES.thRank}>
                  {t('resultsView.rank')}
                </th>
                <th scope="col" style={RV_STYLES.thLeft}>
                  {t('resultsView.fencer')}
                </th>
                <th scope="col" style={RV_STYLES.thLeft}>
                  {t('resultsView.club')}
                </th>
                <th scope="col" style={RV_STYLES.thCenter}>
                  {t('resultsView.eliminated_in')}
                </th>
              </tr>
            </thead>
            <tbody>
              {resultsToDisplay.map(result => (
                <tr
                  key={result.fencer.id}
                  style={{
                    ...getRowStyle(result.rank),
                    borderBottom: '1px solid var(--color-border)',
                  }}
                >
                  <td style={RV_STYLES.tdPad}>
                    <span style={RV_STYLES.tdMedalSpan}>
                      <RankMedal rank={result.rank} />
                    </span>
                    {finalRankLabel(result.rank, result.fencer, result.eliminatedAt)}
                  </td>
                  <td style={RV_STYLES.tdPad}>
                    {result.fencer.firstName} {result.fencer.lastName}
                    {(result.fencer.status === FencerStatus.ABANDONED ||
                      result.fencer.status === FencerStatus.FORFAIT) &&
                      ` (${statusCode(result.fencer.status)})`}
                    {result.fencer.status === FencerStatus.EXCLUDED &&
                      (result.fencer.exclusionReason === 'black_card' ? (
                        <span
                          title={t('resultsView.black_card')}
                          aria-label={t('resultsView.black_card')}
                          data-testid="black-card-icon"
                          style={RV_STYLES.blackCard}
                        />
                      ) : (
                        ' (X)'
                      ))}
                  </td>
                  <td style={RV_STYLES.tdClub}>{result.fencer.club || '-'}</td>
                  <td style={RV_STYLES.tdElim}>{result.eliminatedAt || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!(split && fullResults.length === 0) && <RankingOriginNote lines={origin} />}
      {/* Consolante (docs/adr/0078) : podium à part, sous le classement officiel */}
      <PlateRankingPanel ranking={plateRanking} onExportPdf={() => void exportPlatePDF()} />

      {/* Boutons d'export */}
      <div style={RV_STYLES.exportRow}>
        <button
          onClick={printResults}
          style={RV_STYLES.btnPrint}
          title={t('resultsView.print')}
          aria-label={t('resultsView.print')}
        >
          <Icon icon={Printer} />
        </button>
        <button
          onClick={() => {
            const text = resultsToDisplay
              .map(
                r =>
                  `${r.rank ?? '-'}. ${r.fencer.firstName} ${r.fencer.lastName} (${r.fencer.club || 'Sans club'})`
              )
              .join('\n');
            navigator.clipboard.writeText(text);
            showToast(t('resultsView.copied'), 'success');
          }}
          style={RV_STYLES.btnCopy}
        >
          {t('resultsView.copy')}
        </button>
        <div ref={exportMenuRef} style={RV_STYLES.dropdownWrap}>
          <button
            onClick={() => setIsExportMenuOpen(o => !o)}
            style={{
              ...RV_STYLES.btnExport,
              opacity: isExportingFull ? 0.6 : 1,
              cursor: isExportingFull ? 'wait' : 'pointer',
            }}
            disabled={isExportingFull}
            aria-haspopup="menu"
            aria-expanded={isExportMenuOpen}
          >
            {isExportingFull ? (
              <>
                <span style={RV_STYLES.spinner} /> {t('results.exporting')}
              </>
            ) : (
              <>
                <Icon icon={Upload} /> {t('menu.export')} ▾
              </>
            )}
          </button>
          {isExportMenuOpen && !isExportingFull && (
            <div role="menu" style={RV_STYLES.dropdownMenu}>
              <button
                role="menuitem"
                style={RV_STYLES.dropdownItem}
                onClick={() => {
                  setIsExportMenuOpen(false);
                  exportCSV();
                }}
              >
                {t('results.export_csv')}
              </button>
              <button
                role="menuitem"
                style={RV_STYLES.dropdownItem}
                onClick={() => {
                  setIsExportMenuOpen(false);
                  exportXML();
                }}
              >
                {t('results.export_xml_ffe')}
              </button>
              <button
                role="menuitem"
                style={RV_STYLES.dropdownItem}
                onClick={() => {
                  setIsExportMenuOpen(false);
                  exportXML('fie');
                }}
              >
                {t('results.export_xml_fie')}
              </button>
              <button
                role="menuitem"
                style={RV_STYLES.dropdownItem}
                onClick={() => {
                  setIsExportMenuOpen(false);
                  exportFFF();
                }}
              >
                {t('results.export_fff')}
              </button>
              {filterActive && (
                <button
                  role="menuitem"
                  style={RV_STYLES.dropdownItem}
                  disabled={!filteredFFFAvailable}
                  data-testid="results-export-fff-filtered"
                  onClick={() => {
                    setIsExportMenuOpen(false);
                    exportFilteredFFF();
                  }}
                >
                  {t('results.export_fff_filtered', { criteria: filterSuffix })}
                </button>
              )}
              <button
                role="menuitem"
                style={RV_STYLES.dropdownItem}
                onClick={() => {
                  setIsExportMenuOpen(false);
                  exportPDF();
                }}
              >
                {t('results.export_pdf_ranking')}
              </button>
              <button
                role="menuitem"
                style={RV_STYLES.dropdownItem}
                onClick={() => {
                  setIsExportMenuOpen(false);
                  setIsBookModalOpen(true);
                }}
              >
                {t('results.export_pdf_full_signed')}
              </button>
              <button
                role="menuitem"
                style={RV_STYLES.dropdownItem}
                title={t('results.export_pdf_full_unsigned_title')}
                onClick={() => {
                  setIsExportMenuOpen(false);
                  exportNoSignaturePDF();
                }}
              >
                {t('results.export_pdf_full_unsigned')}
              </button>
              {hasBlackCard && (
                <button
                  role="menuitem"
                  style={RV_STYLES.dropdownItem}
                  title={t('results.export_black_card_report_title')}
                  onClick={() => {
                    setIsExportMenuOpen(false);
                    void exportBlackCardReportPdf();
                  }}
                >
                  {t('results.export_black_card_report')}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Légende */}
      <div style={RV_STYLES.legend}>{t('resultsView.legend')}</div>
      {isBookModalOpen && (
        <BookSectionsModal
          onClose={() => setIsBookModalOpen(false)}
          onConfirm={order => {
            setIsBookModalOpen(false);
            void exportFullPDF(order);
          }}
        />
      )}
    </div>
  );
};

export default React.memo(ResultsView);
