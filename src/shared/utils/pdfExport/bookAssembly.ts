/**
 * BPM - Escrime - Dossier PDF : assemblage pur (page de garde, sommaire, sections), sans rendu ni
 * accès au poste (#1325). Partagé par l'écran (bookPdf) et le moteur (export_results, book).
 * Licensed under GPL-3.0
 */

import { pdfLang, pdfT } from './core';
import { buildBookFrontHTML, escHtml, type BookCoverLine, type BookSectionKind } from './bookToc';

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

/** Sections du dossier assemblées : page de garde avec sommaire, puis les sections (#1325) */
export interface BookAssembly {
  /** Sections retenues, dans l'ordre d'impression */
  chosen: BookItem[];
  competitionTitle: string;
  bookTitle: string;
  logo?: string;
  /** Pages de chaque section ; absent → sommaire sans numéros de page */
  pageCounts?: number[];
  /** Pages de la page de garde (sommaire long) ; défaut 1 */
  frontPages?: number;
  /** Date, lieu, organisateur et horaires de l'épreuve, sous le titre */
  cover?: BookCoverLine[];
}

/** Page de garde seule : à compter quand le sommaire peut déborder (frontPages) */
export function bookFrontHTML(input: BookAssembly): string {
  const { chosen, competitionTitle, logo, pageCounts, frontPages, cover } = input;
  return buildBookFrontHTML({
    competitionTitle,
    toc: chosen.map(i => ({ title: i.title })),
    pageCounts,
    frontPages,
    labels: {
      contents: pdfT('book_contents', 'Sommaire'),
      page: pdfT('book_page', 'Page'),
    },
    logo,
    cover,
  });
}

const bookDocument = (title: string, styles: string, bodies: string[]): string => `<!DOCTYPE html>
<html lang="${pdfLang()}">
<head>
  <meta charset="UTF-8">
  <title>${escHtml(title)}</title>
  <style>
    ${styles}
    .full-export-break { break-before: page; }
  </style>
</head>
<body>
${bodies.map((b, i) => (i === 0 ? '' : '<div class="full-export-break"></div>\n') + b).join('\n')}
</body>
</html>`;

/** Page de garde puis sections ; styles de toutes les parties réunis (un seul document) */
const bookParts = (input: BookAssembly) => {
  const parts = [bookFrontHTML(input), ...input.chosen.map(i => i.html)];
  return {
    styles: parts.map(extractStyleContent).join('\n'),
    bodies: parts.map(extractBodyContent),
  };
};

/**
 * HTML complet du dossier, sans rendu (pur) : commun à l'écran (exportBookPDF) et au moteur
 * (export_results, format book).
 */
export function assembleBookHTML(input: BookAssembly): string {
  const { styles, bodies } = bookParts(input);
  return bookDocument(input.bookTitle, styles, bodies);
}

/**
 * Chaque partie (page de garde, puis chaque section) seule, avec les styles du dossier entier :
 * comptée ainsi, elle prend autant de pages que dans le dossier assemblé (sommaire juste)
 */
export function bookPartsForCount(input: BookAssembly): { front: string; sections: string[] } {
  const { styles, bodies } = bookParts(input);
  const docs = bodies.map(b => bookDocument(input.bookTitle, styles, [b]));
  return { front: docs[0], sections: docs.slice(1) };
}
