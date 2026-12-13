/**
 * BPM - Escrime - Dossier PDF : assemblage pur (page de garde, sommaire, sections), sans rendu ni
 * accès au poste (#1325). Partagé par l'écran (bookPdf) et le moteur (export_results, book).
 * Licensed under GPL-3.0
 */

import { pdfLang, pdfT } from './core';
import { buildBookFrontHTML, escHtml, type BookSectionKind } from './bookToc';

export function extractBodyContent(html: string): string {
  const m = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(html);
  return m ? m[1].trim() : '';
}

export function extractStyleContent(html: string): string {
  const re = /<style[^>]*>([\s\S]*?)<\/style>/gi;
  const parts: string[] = [];
  let m;
  while ((m = re.exec(html)) !== null) parts.push(m[1]);
  return parts.join('\n');
}

export interface BookItem {
  kind: BookSectionKind;
  title: string;
  html: string;
}

/** Sections du dossier assemblées : page de garde, sommaire, puis une section par page (#1325) */
export interface BookAssembly {
  /** Sections retenues, dans l'ordre d'impression */
  chosen: BookItem[];
  competitionTitle: string;
  bookTitle: string;
  logo?: string;
  /** Pages de chaque section ; absent → sommaire sans numéros de page */
  pageCounts?: number[];
}

/**
 * HTML complet du dossier, sans rendu (pur) : commun à l'écran (exportBookPDF) et au moteur
 * (export_results, format book).
 */
export function assembleBookHTML(input: BookAssembly): string {
  const { chosen, competitionTitle, bookTitle, logo, pageCounts } = input;
  const sections = chosen.map(i => i.html);
  const front = buildBookFrontHTML({
    competitionTitle,
    toc: chosen.map(i => ({ title: i.title })),
    pageCounts,
    labels: {
      contents: pdfT('book_contents', 'Sommaire'),
      page: pdfT('book_page', 'Page'),
    },
    logo,
  });
  sections.unshift(front);

  const allStyles = sections.map(extractStyleContent).join('\n');
  const allBodies = sections
    .map(
      (html, i) =>
        (i === 0 ? '' : '<div class="full-export-break"></div>\n') + extractBodyContent(html)
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="${pdfLang()}">
<head>
  <meta charset="UTF-8">
  <title>${escHtml(bookTitle)}</title>
  <style>
    ${allStyles}
    .full-export-break { break-before: page; }
  </style>
</head>
<body>
${allBodies}
</body>
</html>`;
}
