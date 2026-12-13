import { describe, it, expect, vi } from 'vitest';

// Mock d'Electron : sans lui, l'import charge node_modules/electron, dont le
// postinstall télécharge le binaire (échec CI si GitHub renvoie 503/504).
vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() } }));

import { ipcMain } from 'electron';
import { countPdfPages, registerCountPagesHandler } from './pdfPageCount';

describe('countPdfPages', () => {
  it('compte les pages et ignore /Pages', () => {
    const pdf = Buffer.from(
      '<</Type /Pages /Count 2>> <</Type /Page >> <</Type/Page/Parent 1 0 R>>'
    );
    expect(countPdfPages(pdf)).toBe(2);
  });
  it('0 si aucun objet page', () => {
    expect(countPdfPages(Buffer.from('rien'))).toBe(0);
  });
});

// ADR-0030, amendement #2252 : « le canal file:countHtmlPages reste » (sommaire du dossier à l'écran)
describe('registerCountPagesHandler', () => {
  it('enregistre file:countHtmlPages et compte les pages du rendu', async () => {
    const handle = vi.mocked(ipcMain.handle);
    handle.mockClear();
    registerCountPagesHandler(async () => Buffer.from('<</Type /Page>> <</Type /Page>>'));
    expect(handle).toHaveBeenCalledWith('file:countHtmlPages', expect.any(Function));
    const handler = handle.mock.calls[0][1] as (e: unknown, html: unknown) => Promise<unknown>;
    expect(await handler({}, '<p>x</p>')).toEqual({ success: true, pages: 2 });
    expect(await handler({}, '')).toMatchObject({ success: false });
  });
});
