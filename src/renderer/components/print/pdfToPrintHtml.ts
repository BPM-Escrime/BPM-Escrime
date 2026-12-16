/**
 * BPM - Escrime - PDF existant → HTML imprimable (#1872 : facture PDF du matériel du Mode Club)
 * Les pages sont rendues par pdf.js en images, une par feuille : le document passe ensuite par la
 * boîte d'impression intégrée (`platform.print`, ADR-0021) comme n'importe quel autre HTML.
 * Licensed under GPL-3.0
 */

import { base64ToBytes } from '../../../shared/platform/binary';
import { escapeHtml } from '../../../shared/utils/escapeHtml';
import { loadPdfJs } from './pdfjsLoader';

const PDF_PREFIX = 'data:application/pdf;base64,';
/** ≈ 150 dpi : lisible à l'impression sans alourdir le document */
const RENDER_SCALE = 150 / 72;
/** Garde-fou : une facture de plus de 30 pages n'est pas un justificatif de matériel */
const MAX_PAGES = 30;

/** Octets d'un PDF donné en URL de données ; undefined si ce n'en est pas un */
export function pdfDataUrlToBytes(dataUrl: string): Uint8Array | undefined {
  if (!dataUrl.startsWith(PDF_PREFIX)) return undefined;
  try {
    return base64ToBytes(dataUrl.slice(PDF_PREFIX.length));
  } catch {
    return undefined;
  }
}

/** Habillage d'impression : une page du PDF par feuille, sans marge */
export function buildPdfPagesHtml(title: string, images: string[]): string {
  const pages = images.map(src => `<div class="p"><img src="${src}" alt=""></div>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${escapeHtml(title)}</title><style>
@page { margin: 0; }
html, body { margin: 0; padding: 0; }
.p { width: 100vw; height: 100vh; display: flex; align-items: center; justify-content: center; break-after: page; }
.p:last-child { break-after: auto; }
.p img { max-width: 100%; max-height: 100%; }
</style></head><body>${pages}</body></html>`;
}

/**
 * HTML imprimable d'un PDF (URL de données `data:application/pdf;base64,…`).
 * Lève une erreur si le fichier n'est pas un PDF lisible.
 */
export async function pdfDataUrlToPrintHtml(dataUrl: string, title: string): Promise<string> {
  const bytes = pdfDataUrlToBytes(dataUrl);
  if (!bytes) throw new Error('not_a_pdf');
  const lib = await loadPdfJs();
  const task = lib.getDocument({ data: bytes, isEvalSupported: false });
  try {
    const doc = await task.promise;
    const images: string[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: RENDER_SCALE });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      await page.render({ canvasContext: ctx, viewport }).promise;
      images.push(canvas.toDataURL('image/png'));
    }
    return buildPdfPagesHtml(title, images);
  } finally {
    void Promise.resolve(task.destroy()).catch(() => {});
  }
}
