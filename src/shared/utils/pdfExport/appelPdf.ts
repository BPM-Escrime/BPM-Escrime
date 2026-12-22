/**
 * BPM - Escrime - PDF Export Service
 * Export PDF de la liste d'appel
 * Licensed under GPL-3.0
 */

import { Fencer } from '../../types';
import type { PdfTemplate } from '../../types/pdfTemplate.types';
import { exportFileName } from '../fileNames';
import { fileLabel } from './fileLabels';
import { pdfT } from './core';
import { savePDF, printHTML } from './output';
import { generateAppelHTML } from './appelHtml';

export * from './appelHtml';

export async function exportAppelToPDF(
  fencers: Fencer[],
  visibleColumns: string[] = [
    'ref',
    'lastName',
    'firstName',
    'birthDate',
    'club',
    'ranking',
    'status',
  ],
  title: string = pdfT('appel_title', "Liste d'appel"),
  competitionName?: string,
  logoBase64?: string,
  template?: PdfTemplate,
  levels: readonly string[] = [],
  /** Épreuve dans le nom du fichier (#2635), sans l'afficher sur la feuille */
  eventTitle: string | undefined = competitionName
): Promise<void> {
  if (fencers.length === 0)
    throw new Error(pdfT('appel_empty', "Aucun tireur dans la liste d'appel"));
  const html = generateAppelHTML(
    fencers,
    visibleColumns,
    title,
    competitionName,
    logoBase64,
    template,
    levels
  );
  await savePDF(html, exportFileName([fileLabel.rollCall(), eventTitle], 'pdf'));
}

/** Impression directe depuis l'écran Appel (#2718) : boîte d'impression intégrée, avec aperçu. */
export async function printAppelHTML(
  fencers: Fencer[],
  visibleColumns: string[],
  competitionName?: string,
  logoBase64?: string,
  template?: PdfTemplate,
  levels: readonly string[] = []
): Promise<void> {
  if (fencers.length === 0)
    throw new Error(pdfT('appel_empty', "Aucun tireur dans la liste d'appel"));
  await printHTML(
    generateAppelHTML(
      fencers,
      visibleColumns,
      pdfT('appel_title', "Liste d'appel"),
      competitionName,
      logoBase64,
      template,
      levels
    )
  );
}
