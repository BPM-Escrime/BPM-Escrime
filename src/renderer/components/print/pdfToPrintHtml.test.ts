// @vitest-environment jsdom
/**
 * BPM - Escrime - PDF existant → HTML imprimable (#1872) : lecture de l'URL de données et habillage
 * Licensed under GPL-3.0
 */
import { describe, it, expect } from 'vitest';
import { buildPdfPagesHtml, pdfDataUrlToBytes } from './pdfToPrintHtml';

describe('pdfDataUrlToBytes', () => {
  it('décode une URL de données PDF', () => {
    const bytes = pdfDataUrlToBytes('data:application/pdf;base64,JVBERg==');
    expect(Array.from(bytes ?? [])).toEqual([0x25, 0x50, 0x44, 0x46]);
  });

  it('refuse ce qui n’est pas un PDF ou un base64 invalide', () => {
    expect(pdfDataUrlToBytes('data:image/png;base64,AAAA')).toBeUndefined();
    expect(pdfDataUrlToBytes('data:application/pdf;base64,***')).toBeUndefined();
  });
});

describe('buildPdfPagesHtml', () => {
  it('place une page par feuille et échappe le titre', () => {
    const html = buildPdfPagesHtml('Facture <x>', [
      'data:image/png;base64,A',
      'data:image/png;base64,B',
    ]);
    expect(html).toContain('<title>Facture &lt;x&gt;</title>');
    expect(html.match(/class="p"/g)).toHaveLength(2);
    expect(html).toContain('@page { margin: 0; }');
  });
});
