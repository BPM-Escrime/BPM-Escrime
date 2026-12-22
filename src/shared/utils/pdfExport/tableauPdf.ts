/**
 * BPM - Escrime - PDF Export Service
 * Export PDF du tableau d'élimination directe (feuilles d'arbitrage)
 * Licensed under GPL-3.0
 */

import { pdfFileName } from './fileNames';
import type { PdfTemplate } from '../../types/pdfTemplate.types';
import { pdfT } from './core';
import { savePDF, printHTML } from './output';
import {
  realMatches,
  generateTableauHTML,
  type TableauMatchForPDF,
  type TableauSheetOptions,
} from './tableauHtml';

export * from './tableauHtml';

export async function exportTableauToPDF(
  matches: TableauMatchForPDF[],
  matchesPerPage: number,
  title: string = pdfT('tableau_title', 'Tableau Élimination Directe'),
  logoBase64?: string,
  template?: PdfTemplate,
  signatures?: Record<string, { A?: string; B?: string }>,
  options?: TableauSheetOptions
): Promise<boolean> {
  const real = realMatches(matches);
  if (real.length === 0) {
    throw new Error(
      pdfT(
        'tableau_no_match_export',
        'Aucun match à exporter (tous sont des exempts ou sans tireurs assignés)'
      )
    );
  }

  const html = generateTableauHTML(
    matches,
    matchesPerPage,
    title,
    logoBase64,
    template,
    false,
    signatures,
    options
  );
  return savePDF(html, options?.fileName ?? pdfFileName([title]));
}

export async function printTableauHTML(
  matches: TableauMatchForPDF[],
  matchesPerPage: number,
  title: string = pdfT('tableau_title', 'Tableau Élimination Directe'),
  logoBase64?: string,
  template?: PdfTemplate,
  signatures?: Record<string, { A?: string; B?: string }>,
  options?: TableauSheetOptions
): Promise<void> {
  const real = realMatches(matches);
  if (real.length === 0) {
    throw new Error(
      pdfT(
        'tableau_no_match_print',
        'Aucun match à imprimer (tous sont des exempts ou sans tireurs assignés)'
      )
    );
  }
  const html = generateTableauHTML(
    matches,
    matchesPerPage,
    title,
    logoBase64,
    template,
    false,
    signatures,
    options
  );
  return printHTML(html);
}
