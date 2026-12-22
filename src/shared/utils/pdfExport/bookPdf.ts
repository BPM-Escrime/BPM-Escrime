/**
 * BPM - Escrime - Dossier PDF : comptage des pages et enregistrement (#1325)
 * Commun au dossier individuel (fullCompetitionPdf) et au dossier équipes (teamPdf).
 * Licensed under GPL-3.0
 */

import { defaultPlatform } from '../../platform/platforms';
import { pdfT } from './core';
import { savePDF } from './output';
import { orderBookSections, type BookCoverLine, type BookSectionKind } from './bookToc';
import { assembleBookHTML, bookPartsForCount, type BookItem } from './bookAssembly';

export {
  assembleBookHTML,
  bookFrontHTML,
  bookPartsForCount,
  extractBodyContent,
  extractStyleContent,
  type BookAssembly,
  type BookItem,
} from './bookAssembly';

export interface BookInput {
  items: BookItem[];
  /** Types inclus, dans l'ordre d'impression ; défaut : tout, ordre d'origine */
  sectionOrder?: BookSectionKind[];
  competitionTitle: string;
  bookTitle: string;
  filename: string;
  logo?: string;
  /** Date, lieu, organisateur et horaires, sur la page de garde */
  cover?: BookCoverLine[];
}

/**
 * Pages de chaque section, comptées par le bureau (ADR-0030) ; undefined sans bureau ou au
 * premier échec : le sommaire est alors sans numéros de page.
 */
export async function countSectionPages(sections: string[]): Promise<number[] | undefined> {
  try {
    const desktop = defaultPlatform.desktop;
    if (!desktop?.countHtmlPages) return undefined;
    const counts: number[] = [];
    for (const html of sections) {
      const pages = await desktop.countHtmlPages(html);
      if (!pages) return undefined;
      counts.push(pages);
    }
    return counts;
  } catch {
    return undefined;
  }
}

export async function exportBookPDF(input: BookInput): Promise<void> {
  const { sectionOrder, competitionTitle, bookTitle, filename, logo, cover } = input;
  const chosen = orderBookSections(input.items, sectionOrder);
  if (chosen.length === 0) throw new Error(pdfT('no_data', 'Aucune donnée à exporter'));

  // Sommaire avec numéros de page réels (#1325) : pages de chaque section comptées par un rendu,
  // puis la page de garde, sommaire compris, comptée elle aussi ; repli sans numéros.
  // Chaque partie comptée avec les styles du dossier entier : mêmes pages qu'une fois assemblée
  const book = { chosen, competitionTitle, bookTitle, logo, cover };
  const parts = bookPartsForCount(book);
  const pageCounts = await countSectionPages(parts.sections);
  const front = pageCounts ? await countSectionPages([parts.front]) : undefined;
  const combined = assembleBookHTML({ ...book, pageCounts, frontPages: front?.[0] });
  await savePDF(combined, filename);
}
