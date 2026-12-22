/**
 * BPM - Escrime - PDF Export Service
 * Export PDF du classement général
 * Licensed under GPL-3.0
 */

import { exportFileName } from '../fileNames';
import { fileLabel } from './fileLabels';
import { savePDF, printHTML } from './output';
import { buildRankingHTML } from './rankingHtml';

export * from './rankingHtml';

/** Classement général en PDF, nommé d'après l'épreuve (#2635) */
export async function exportRankingToPDF(
  args: Readonly<Parameters<typeof buildRankingHTML>>,
  competitionName?: string
): Promise<void> {
  await savePDF(
    buildRankingHTML(...args),
    exportFileName([fileLabel.generalRanking(), competitionName], 'pdf')
  );
}

/** Impression du classement (boîte d'impression intégrée avec aperçu, #1214) */
export async function printRankingHTML(
  ...args: Parameters<typeof buildRankingHTML>
): Promise<void> {
  await printHTML(buildRankingHTML(...args));
}
