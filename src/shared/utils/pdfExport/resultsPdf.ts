/**
 * BPM - Escrime - PDF Export Service
 * Export PDF des résultats finaux
 * Licensed under GPL-3.0
 */

import { exportFileName } from '../fileNames';
import { fileLabel } from './fileLabels';
import type { PdfTemplate } from '../../types/pdfTemplate.types';
import { pdfT } from './core';
import { savePDF, printHTML } from './output';
import type { RankingOriginLine } from '../../domain/ranking/rankingOrigin';
import { generateResultsHTML, type FinalResultForPDF } from './resultsHtml';

export * from './resultsHtml';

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
