/**
 * BPM - Escrime - Dossier PDF : comptage des pages et enregistrement (#1325)
 * Commun au dossier individuel (fullCompetitionPdf) et au dossier équipes (teamPdf).
 * Licensed under GPL-3.0
 */

import { defaultPlatform } from '../../platform/platforms';
import { savePDF, pdfT } from './core';
import { orderBookSections, type BookSectionKind } from './bookToc';
import { assembleBookHTML, type BookItem } from './bookAssembly';

export {
  assembleBookHTML,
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
  const { sectionOrder, competitionTitle, bookTitle, filename, logo } = input;
  const chosen = orderBookSections(input.items, sectionOrder);
  if (chosen.length === 0) throw new Error(pdfT('no_data', 'Aucune donnée à exporter'));

  // Sommaire avec numéros de page réels (#1325) : pages de chaque section comptées par un rendu,
  // puis page de garde (1) + sommaire (1) en tête ; repli sur un sommaire sans numéros.
  const pageCounts = await countSectionPages(chosen.map(i => i.html));
  const combined = assembleBookHTML({ chosen, competitionTitle, bookTitle, logo, pageCounts });
  await savePDF(combined, filename);
}
