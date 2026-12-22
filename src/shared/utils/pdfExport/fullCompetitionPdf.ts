/**
 * BPM - Escrime - PDF Export Service
 * Export PDF complet d'une compétition (appel, poules, classements, tableaux, résultats)
 * Licensed under GPL-3.0
 */

import { Pool } from '../../types';
import type { PdfTemplate } from '../../types/pdfTemplate.types';
import { MAX_MATCHES_PER_PAGE_TABLEAU } from '../pdfConstants';
import { exportFileName } from '../fileNames';
import { fileLabel } from './fileLabels';
import { pdfLang, pdfT } from './core';
import { savePDF } from './output';
import { generatePoolHTML } from './poolPdf';
import { TableauMatchForPDF, generateTableauHTML, getTableauRoundName } from './tableauPdf';
import { exportBookPDF, extractBodyContent, extractStyleContent } from './bookPdf';
import {
  announcedSheetTimes,
  fullCompetitionBookItems,
  fullCompetitionBookTitle,
  type FullCompetitionExportData,
} from './fullCompetitionBook';
import { bookCoverLines } from './bookCover';
import type { AnnouncedSchedule } from '../../types/eventDay';

export {
  fullCompetitionBookItems,
  fullCompetitionBookTitle,
  type FullCompetitionExportData,
} from './fullCompetitionBook';

// ─── Export complet compétition ───────────────────────────────────────────────

export async function exportFullCompetitionPDF(data: FullCompetitionExportData): Promise<void> {
  const logo = localStorage.getItem('bellepoule-logo') ?? undefined;
  const { competitionTitle, sectionOrder } = data;
  await exportBookPDF({
    items: fullCompetitionBookItems(data, logo),
    sectionOrder,
    competitionTitle,
    bookTitle: fullCompetitionBookTitle(competitionTitle),
    filename: exportFileName([fileLabel.fullExport(), competitionTitle], 'pdf'),
    logo,
    cover: bookCoverLines(data.coverInfo),
  });
}

// ─── Export poules + tableaux sans signature ───────────────────────────────────

export interface NoSignatureExportData {
  pools: Pool[];
  tableauMatches: TableauMatchForPDF[];
  consolationBrackets: { id: string; name: string; matches: TableauMatchForPDF[] }[];
  competitionTitle: string;
  /** Catégorie et sexe de l'épreuve, en-tête des feuilles de tableau (#2491) */
  epreuveTag?: string;
  /** Modèle des feuilles de poule (docType `pool`) — jamais le modèle classement (#1712) */
  poolTemplate?: PdfTemplate;
  /** Modèle des tableaux (docType `tableau`) — jamais le modèle classement (#1712) */
  tableauTemplate?: PdfTemplate;
  /** Horaire annoncé, comme le PDF complet avec signatures (docs/adr/0079 §9, #2813) */
  announcedSchedule?: AnnouncedSchedule | null;
  /** Poules du tour courant, celles des blocs de poule du plan */
  announcedPools?: ReadonlyArray<{ id: string; number: number }>;
}

/**
 * Exporte uniquement les poules et les tableaux d'élimination directe,
 * sans les signatures des combattants (aucune signature n'est transmise aux générateurs).
 */
export async function exportPoolsAndTableauxNoSignaturePDF(
  data: NoSignatureExportData
): Promise<void> {
  const logo = localStorage.getItem('bellepoule-logo') ?? undefined;
  const {
    pools,
    tableauMatches,
    consolationBrackets,
    competitionTitle,
    epreuveTag,
    poolTemplate,
    tableauTemplate,
  } = data;
  // Heure annoncée (docs/adr/0079 §9, #2813) : même règle que le PDF complet avec signatures
  const { poolStarts, withRoundStart } = announcedSheetTimes(
    data.announcedSchedule,
    data.announcedPools
  );

  const sections: string[] = [];

  for (const pool of pools) {
    sections.push(
      generatePoolHTML(
        pool,
        {
          title: `${pdfT('pool_n', 'Poule {{n}}', { n: pool.number })} — ${competitionTitle}`,
          logoBase64: logo,
          competitionName: competitionTitle,
          ocrMarks: false,
          announcedStart: poolStarts[pool.id] ?? null,
        },
        poolTemplate
      )
    );
  }

  const rounds = [...new Set(tableauMatches.map(m => m.round))].sort((a, b) => b - a);
  for (const round of rounds) {
    const roundMatches = tableauMatches
      .filter(m => m.round === round && !m.isBye)
      .map(withRoundStart);
    if (roundMatches.length === 0) continue;
    sections.push(
      generateTableauHTML(
        roundMatches,
        MAX_MATCHES_PER_PAGE_TABLEAU,
        `${getTableauRoundName(round)} — ${competitionTitle}`,
        logo,
        tableauTemplate,
        true,
        undefined,
        { epreuveTag }
      )
    );
  }

  for (const bracket of consolationBrackets) {
    const bRounds = [...new Set(bracket.matches.map(m => m.round))].sort((a, b) => b - a);
    for (const round of bRounds) {
      const roundMatches = bracket.matches.filter(m => m.round === round && !m.isBye);
      if (roundMatches.length === 0) continue;
      sections.push(
        generateTableauHTML(
          roundMatches,
          MAX_MATCHES_PER_PAGE_TABLEAU,
          `${bracket.name} — ${getTableauRoundName(round)} — ${competitionTitle}`,
          logo,
          tableauTemplate,
          true,
          undefined,
          { epreuveTag }
        )
      );
    }
  }

  if (sections.length === 0) throw new Error(pdfT('no_data', 'Aucune donnée à exporter'));

  const allStyles = sections.map(extractStyleContent).join('\n');
  const allBodies = sections
    .map(
      (html, i) =>
        (i === 0 ? '' : '<div class="full-export-break"></div>\n') + extractBodyContent(html)
    )
    .join('\n');

  const combined = `<!DOCTYPE html>
<html lang="${pdfLang()}">
<head>
  <meta charset="UTF-8">
  <title>${pdfT('export_no_signature', 'Export sans signature')} — ${competitionTitle}</title>
  <style>
    ${allStyles}
    .full-export-break { break-before: page; }
  </style>
</head>
<body>
${allBodies}
</body>
</html>`;

  await savePDF(
    combined,
    exportFileName([fileLabel.fullExportUnsigned(), competitionTitle], 'pdf')
  );
}
