// @vitest-environment jsdom
/**
 * Aperçu des modèles PDF : heure annoncée d'exemple sur la feuille de poule et la feuille de match
 * (docs/adr/0079 §9, amendé pour #2813), pour voir où tombe l'heure du plan publié.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { buildDefaultTemplate } from '../../shared/types/pdfTemplate.types';
import { announcedTimeLabel } from '../../shared/utils/pdfExport/announcedTime';
import { PREVIEW_ANNOUNCED_START } from '../../shared/utils/pdfPreviewData';

const written = vi.hoisted(() => ({ html: [] as string[] }));
vi.mock('../utils/writeHtmlWithCssom', () => ({
  writeHtmlWithCssom: (_doc: unknown, html: string) => written.html.push(html),
}));

import PdfPreview from './PdfPreview';

beforeEach(() => {
  written.html = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('aperçu des modèles PDF : heure annoncée d’exemple (#2813)', () => {
  const time = announcedTimeLabel(PREVIEW_ANNOUNCED_START);

  it('heure d’exemple : 10:30', () => {
    expect(time).toBe('10:30');
  });

  it('feuille de poule', () => {
    render(<PdfPreview template={buildDefaultTemplate('pool')} docType="pool" />);
    expect(written.html[written.html.length - 1]).toContain(time);
  });

  it('feuille de match du tableau', () => {
    render(<PdfPreview template={buildDefaultTemplate('tableau')} docType="tableau" />);
    const html = written.html[written.html.length - 1] ?? '';
    expect(html).toContain(time);
    expect(html).not.toContain('___:___');
  });
});
