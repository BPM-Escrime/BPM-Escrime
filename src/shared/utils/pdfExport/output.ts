/**
 * BPM - Escrime - PDF Export Service
 * Enregistrement et impression par le poste (interface seulement, ADR-0030, #2755)
 * Licensed under GPL-3.0
 */

import { defaultPlatform, PlatformError } from '../../platform/platforms';
import { pdfT } from './core';

/** Cause d'échec du main si elle existe, sinon le libellé traduit */
const failure = (e: unknown, key: string, fr: string): Error =>
  new Error(e instanceof PlatformError && e.detail ? e.detail : pdfT(key, fr));

/** Enregistre le HTML en PDF (dialogue du poste, ADR-0021) ; false si annulé (#2603). */
export async function savePDF(html: string, defaultName: string): Promise<boolean> {
  const platform = defaultPlatform;
  if (!platform.capabilities.printToPdf || !platform.exportPdf) {
    throw new Error(pdfT('api_unavailable', 'API Electron non disponible'));
  }
  try {
    return await platform.exportPdf(html, {
      title: pdfT('save_title', 'Enregistrer le PDF'),
      suggestedName: defaultName,
    });
  } catch (e) {
    throw failure(e, 'generation_failed', 'Échec de la génération PDF');
  }
}

/** Impression : boîte d'impression intégrée (aperçu) dans Electron (#1214), sinon celle du navigateur. */
export async function printHTML(html: string): Promise<void> {
  try {
    await defaultPlatform.print(html);
  } catch (e) {
    throw failure(e, 'print_failed', "Échec de l'impression");
  }
}
