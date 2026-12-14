/**
 * BPM - Escrime - Pages d'un PDF rendu par Chromium (sommaire du dossier, #1325)
 * Sans Electron : partagé par le canal file:countHtmlPages et le moteur (export_results, book).
 * Licensed under GPL-3.0
 */

/** Compte les pages d'un PDF produit par Chromium (objets « /Type /Page », hors « /Pages »). */
export function countPdfPages(data: Buffer): number {
  const m = data.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g);
  return m ? m.length : 0;
}
