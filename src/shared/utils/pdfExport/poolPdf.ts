/**
 * BPM - Escrime - PDF Export Service
 * Export PDF des poules (grille, matchs, statistiques)
 * Licensed under GPL-3.0
 */

import { allPoolsFileName, pdfFileName } from './fileNames';
import { Pool } from '../../types';
import type { PdfTemplate } from '../../types/pdfTemplate.types';
import { pdfT } from './core';
import { savePDF, printHTML } from './output';
import {
  buildPoolExportHTML,
  buildCombinedPoolsHTML,
  type PoolExportOptions,
  type PoolStripQr,
} from './poolHtml';

export * from './poolHtml';

export async function exportPoolToPDF(
  pool: Pool,
  options: PoolExportOptions = {},
  template?: PdfTemplate
): Promise<boolean> {
  const html = await buildPoolExportHTML(pool, options, template);
  return savePDF(
    html,
    pdfFileName([pdfT('pool_n', 'Poule {{n}}', { n: pool.number }), options.competitionName])
  );
}

export async function exportMultiplePoolsToPDF(
  pools: Pool[],
  title: string = pdfT('pools_export_title', 'Export des Poules'),
  logoBase64?: string,
  template?: PdfTemplate,
  competitionName?: string,
  stripQrs?: Record<string, PoolStripQr>,
  /** Tour de poules : dans le nom du fichier (#2601) */
  round?: number,
  announcedStarts?: Readonly<Record<string, string | null | undefined>>
): Promise<boolean> {
  if (pools.length === 0) throw new Error(pdfT('no_pool_export', 'Aucune poule à exporter'));
  // Un seul PDF pour toutes les poules (#1413)
  const combined = await buildCombinedPoolsHTML(
    pools,
    title,
    logoBase64,
    template,
    competitionName,
    stripQrs,
    round,
    announcedStarts
  );
  return savePDF(combined, allPoolsFileName(competitionName, round, pools));
}

// ─── Impression Poule (dialogue d'impression natif) ───────────────────────────

async function sendHtmlToPrint(html: string): Promise<void> {
  return printHTML(html);
}

export async function printPoolHTML(
  pool: Pool,
  options: PoolExportOptions = {},
  template?: PdfTemplate
): Promise<void> {
  const html = await buildPoolExportHTML(pool, options, template);
  return sendHtmlToPrint(html);
}

export async function printMultiplePoolsHTML(
  pools: Pool[],
  title: string = pdfT('pools_print_title', 'Impression des Poules'),
  logoBase64?: string,
  template?: PdfTemplate,
  competitionName?: string,
  stripQrs?: Record<string, PoolStripQr>,
  announcedStarts?: Readonly<Record<string, string | null | undefined>>
): Promise<void> {
  if (pools.length === 0) throw new Error(pdfT('no_pool_print', 'Aucune poule à imprimer'));
  // Même mécanisme que l'export PDF (#1413) : un seul document, une seule fenêtre d'impression
  const combined = await buildCombinedPoolsHTML(
    pools,
    title,
    logoBase64,
    template,
    competitionName,
    stripQrs,
    undefined,
    announcedStarts
  );
  return sendHtmlToPrint(combined);
}
