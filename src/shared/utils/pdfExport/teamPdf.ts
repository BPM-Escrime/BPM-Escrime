/**
 * BPM - Escrime - PDF Export Service
 * Export PDF des compétitions par équipes : poules, tableau, classement (#1087)
 * Licensed under GPL-3.0
 */

import type { TeamMatchRow, TeamRow } from '../../domain/teams/team.types';
import { exportFileName } from '../fileNames';
import { fileLabel } from './fileLabels';
import { pdfT } from './core';
import { savePDF } from './output';
import { exportBookPDF, type BookItem } from './bookPdf';
import type { BookSectionKind } from './bookToc';
import {
  generateTeamPoolsHTML,
  generateTeamTableauHTML,
  generateTeamRankingHTML,
  type TeamPdfOptions,
  type TeamClassificationTablePdf,
  type TeamFinalRankingView,
} from './teamHtml';

export * from './teamHtml';

// ─── Export ───────────────────────────────────────────────────────────────────

export async function exportTeamPoolsToPDF(
  opts: TeamPdfOptions,
  matches: TeamMatchRow[]
): Promise<void> {
  if (matches.length === 0)
    throw new Error(pdfT('team_no_pool_match', 'Aucune rencontre de poule'));
  await savePDF(
    generateTeamPoolsHTML(opts, matches),
    exportFileName([fileLabel.teamPools(), opts.title], 'pdf')
  );
}

export async function exportTeamTableauToPDF(
  opts: TeamPdfOptions,
  rankedTeams: TeamRow[],
  tableauMatches: TeamMatchRow[],
  classification: TeamClassificationTablePdf[] = []
): Promise<void> {
  if (rankedTeams.length < 2) throw new Error(pdfT('team_min_two', 'Au moins 2 équipes requises'));
  await savePDF(
    generateTeamTableauHTML(opts, rankedTeams, tableauMatches, classification),
    exportFileName([fileLabel.teamTableau(), opts.title], 'pdf')
  );
}

export async function exportTeamRankingToPDF(
  opts: TeamPdfOptions,
  ranking: TeamFinalRankingView
): Promise<void> {
  if (ranking.rows.length === 0) throw new Error(pdfT('team_none', 'Aucune équipe'));
  await savePDF(
    generateTeamRankingHTML(opts, ranking),
    exportFileName([fileLabel.teamRanking(), opts.title], 'pdf')
  );
}

/**
 * Dossier équipes : page de garde, sommaire, poules, tableau, classement (#1325). `rankedTeams` :
 * têtes de série du tableau tiré (teams.tableauSeeds) ; `ranking` : classement final de l'état
 * (teams.finalRanking), docs/adr/0044.
 */
export async function exportTeamBookToPDF(
  opts: TeamPdfOptions,
  matches: TeamMatchRow[],
  rankedTeams: TeamRow[],
  tableauMatches: TeamMatchRow[],
  ranking: TeamFinalRankingView,
  sectionOrder?: BookSectionKind[],
  /** Tableaux de classement (docs/adr/0046) */
  classification: TeamClassificationTablePdf[] = []
): Promise<void> {
  const items: BookItem[] = [];
  if (matches.length > 0)
    items.push({
      kind: 'teamPools',
      title: pdfT('team_pools_title', 'Poules équipes'),
      html: generateTeamPoolsHTML(opts, matches),
    });
  if (rankedTeams.length >= 2 && tableauMatches.length > 0)
    items.push({
      kind: 'teamTableau',
      title: pdfT('team_tableau_title', 'Tableau équipes'),
      html: generateTeamTableauHTML(opts, rankedTeams, tableauMatches, classification),
    });
  if (ranking.rows.length > 0)
    items.push({
      kind: 'teamRanking',
      title: pdfT('team_ranking_title', 'Classement équipes'),
      html: generateTeamRankingHTML(opts, ranking),
    });
  await exportBookPDF({
    items,
    sectionOrder,
    competitionTitle: opts.title,
    bookTitle: `${pdfT('full_export', 'Export complet')} — ${opts.title}`,
    filename: exportFileName([fileLabel.teamBook(), opts.title], 'pdf'),
    logo: localStorage.getItem('bellepoule-logo') ?? undefined,
  });
}
