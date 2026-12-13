/**
 * BPM - Escrime - PDF Export Service
 * Export PDF des résultats finaux
 * Licensed under GPL-3.0
 */

import { exportFileName } from '../fileNames';
import { fileLabel } from './fileLabels';
import { Fencer, FencerStatus } from '../../types';
import type { PdfTemplate } from '../../types/pdfTemplate.types';
import {
  savePDF,
  printHTML,
  buildCssOverrides,
  assembleBody,
  BASE_CSS,
  pdfLang,
  pdfT,
  templateFor,
} from './core';
import { getActiveLocale } from '../localeFormat';
import { statusCode, finalRankLabel } from '../forfeit';
import { escHtml } from './bookToc';
import {
  identityColumns,
  pickRankingColumns,
  RANKING_ORIGIN_CSS,
  rankingOriginSection,
  type RankingPdfColumn,
} from './rankingPdf';
import type { RankingOriginLine } from '../../domain/ranking/rankingOrigin';

// ─── Export Résultats Finaux ───────────────────────────────────────────────────

export interface FinalResultForPDF {
  /** null : classement perdu (carton noir, #1418) */
  rank: number | null;
  fencer: Fencer;
  eliminatedAt?: string;
}

/** Colonnes du classement final sans modèle */
const RESULTS_DEFAULT_COLUMNS = ['rank', 'lastName', 'firstName', 'club', 'eliminatedAt'];

export function generateResultsHTML(
  results: FinalResultForPDF[],
  title: string,
  logoBase64?: string,
  rawTemplate?: PdfTemplate,
  /** Origine du classement tirée de la formule (#2740), élément du modèle « Classement » */
  origin?: readonly RankingOriginLine[]
): string {
  const template = templateFor(rawTemplate, 'ranking');
  const now = new Date().toLocaleDateString(getActiveLocale(), {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const medals: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' };

  const columns: RankingPdfColumn<FinalResultForPDF>[] = [
    ...identityColumns<FinalResultForPDF>(
      r => r.fencer,
      r =>
        `${medals[r.rank ?? 0] ?? ''} ${escHtml(String(finalRankLabel(r.rank, r.fencer, r.eliminatedAt)))}`,
      r =>
        r.fencer.status === FencerStatus.ABANDONED || r.fencer.status === FencerStatus.FORFAIT
          ? ` <span style="color:#ef4444;font-size:8pt">(${statusCode(r.fencer.status)})</span>`
          : r.fencer.status === FencerStatus.EXCLUDED
            ? r.fencer.exclusionReason === 'black_card'
              ? ` <span title="${pdfT('black_card', 'Carton noir')}" style="display:inline-block;width:7pt;height:10pt;margin-left:4pt;background:#000;border-radius:1pt;vertical-align:-1pt"></span>`
              : ' <span style="color:#ef4444;font-size:8pt">(X)</span>'
            : ''
    ),
    {
      id: 'eliminatedAt',
      th: () => `<th>${pdfT('col_eliminated_in', 'Éliminé en')}</th>`,
      td: r =>
        `<td style="text-align:center;color:var(--gray-dark)">${escHtml(r.eliminatedAt ?? '-')}</td>`,
    },
  ];
  // Colonnes du modèle (#2475) que le classement final connaît, sinon le défaut
  const active = pickRankingColumns(columns, template, RESULTS_DEFAULT_COLUMNS);
  const rows = results
    .map(r => `\n<tr>\n  ${active.map(c => c.td(r)).join('\n  ')}\n</tr>`)
    .join('');

  // Données saisies (titre, noms, clubs) échappées : le HTML est rendu en PDF (#1880)
  const effectiveTitle = escHtml(template?.customTitle?.trim() || title);
  const cssOverrides = template ? buildCssOverrides(template) : '';

  const sections: Record<string, string> = {
    header: `
  <div class="doc-header">
    ${logoBase64 ? `<img class="doc-header-logo" src="${escHtml(logoBase64)}" alt="Logo" />` : ''}
    <div class="doc-header-left">
      <h1>${effectiveTitle}</h1>
      <div class="subtitle">${pdfT('final_ranking', 'Classement final')} — ${pdfT('fencers_count', results.length > 1 ? '{{count}} tireurs' : '{{count}} tireur', { count: results.length })}</div>
    </div>
    <div class="doc-header-badge" style="font-size:11pt">RF</div>
  </div>`,
    'gold-bar': `  <div class="gold-bar"></div>`,
    // Même id que le modèle « ranking » (sinon la table disparaît, #1214)
    'ranking-table': `
  <table class="results-list">
    <thead><tr>${active.map(c => c.th()).join('')}</tr></thead>
    <tbody>${rows}</tbody>
  </table>`,
    'ranking-origin': rankingOriginSection(origin),
    footer: `
  <div class="doc-footer">
    <span>BPM - Escrime</span>
    <span>${now}</span>
  </div>`,
  };

  const defaultOrder = ['header', 'gold-bar', 'ranking-table', 'ranking-origin', 'footer'];
  const body = assembleBody(sections, template, defaultOrder);

  return `<!DOCTYPE html>
<html lang="${pdfLang()}">
<head>
  <meta charset="UTF-8">
  <title>${effectiveTitle}</title>
  <style>
    ${BASE_CSS}
    ${cssOverrides}
    table.results-list { width: 100%; border-collapse: collapse; font-size: 9pt; }
    .results-list th {
      background: var(--navy); color: var(--white);
      font-size: 8pt; font-weight: 700; text-transform: uppercase;
      letter-spacing: 0.8px; padding: 2.5mm 3mm; text-align: center;
    }
    .results-list td { padding: 2mm 3mm; border-bottom: 1px solid var(--gray-light); vertical-align: middle; }
    .results-list tr:nth-child(even) td { background: var(--gray-xlight); }
    .results-list tr:nth-child(1) td:first-child { color: #d97706; font-size: 11pt; }
    .results-list tr:nth-child(2) td:first-child { color: #6b7280; font-size: 11pt; }
    .results-list tr:nth-child(3) td:first-child { color: #92400e; font-size: 11pt; }
    ${RANKING_ORIGIN_CSS}
  </style>
</head>
<body>
${body}
</body>
</html>`;
}

export async function exportResultsToPDF(
  results: FinalResultForPDF[],
  title: string = pdfT('results_title', 'Résultats Finaux'),
  logoBase64?: string,
  template?: PdfTemplate,
  competitionName?: string,
  origin?: readonly RankingOriginLine[]
): Promise<void> {
  if (results.length === 0) throw new Error(pdfT('results_empty', 'Aucun résultat à exporter'));
  const html = generateResultsHTML(results, title, logoBase64, template, origin);
  await savePDF(html, exportFileName([fileLabel.finalResults(), competitionName], 'pdf'));
}

/** Impression des résultats finaux (boîte d'impression intégrée avec aperçu, #1214) */
export async function printResultsHTML(
  results: FinalResultForPDF[],
  title: string = pdfT('results_title', 'Résultats Finaux'),
  logoBase64?: string,
  template?: PdfTemplate,
  origin?: readonly RankingOriginLine[]
): Promise<void> {
  if (results.length === 0) throw new Error(pdfT('results_empty', 'Aucun résultat à exporter'));
  await printHTML(generateResultsHTML(results, title, logoBase64, template, origin));
}
