import { describe, it, expect } from 'vitest';
import { parseCliArgs } from './cliArgs';

describe('parseCliArgs', () => {
  it('sans option : mode fenêtré', () => {
    expect(parseCliArgs(['electron', '.'])).toEqual({
      headless: false,
      batchImport: null,
      dryRun: false,
      mcp: false,
      mcpPort: null,
      mcpWrite: false,
      mcpPrintConfig: false,
      mcpNewToken: false,
      remote: false,
      remoteCompetition: null,
      remotePort: null,
      server: false,
      initAdminPassword: false,
      resetAdminPassword: false,
      serverPort: null,
      serverHttp: false,
    });
  });

  it('--server : serveur du poste pour cette exécution, implique --headless', () => {
    expect(parseCliArgs(['app', '--server'])).toMatchObject({
      headless: true,
      server: true,
      serverPort: null,
      serverHttp: false,
    });
    expect(parseCliArgs(['app', '--server', '--server-port=8070', '--server-http'])).toMatchObject({
      server: true,
      serverPort: 8070,
      serverHttp: true,
    });
    // Port hors bornes : ignoré
    expect(parseCliArgs(['app', '--server', '--server-port=80']).serverPort).toBeNull();
    expect(parseCliArgs(['app', '--server', '--server-port=65536']).serverPort).toBeNull();
    expect(parseCliArgs(['app', '--server', '--server-port=65535']).serverPort).toBe(65535);
    expect(parseCliArgs(['app', '--server-port=8070']).server).toBe(false);
  });

  it('BPM_ESCRIME_SERVER=1 équivaut à --server', () => {
    expect(parseCliArgs(['app'], { BPM_ESCRIME_SERVER: '1' })).toMatchObject({
      headless: true,
      server: true,
    });
    expect(parseCliArgs(['app'], { BPM_ESCRIME_SERVER: '0' }).server).toBe(false);
  });

  it('--remote : serveur distant au lancement, implique --headless', () => {
    expect(parseCliArgs(['app', '--remote'])).toMatchObject({
      headless: true,
      remote: true,
      remoteCompetition: null,
      remotePort: null,
    });
    expect(
      parseCliArgs(['app', '--remote', '--remote-competition', 'abc', '--remote-port=8070'])
    ).toMatchObject({ remote: true, remoteCompetition: 'abc', remotePort: 8070 });
    // Port hors bornes : ignoré
    expect(parseCliArgs(['app', '--remote', '--remote-port=80']).remotePort).toBeNull();
    expect(parseCliArgs(['app', '--remote-competition']).remoteCompetition).toBeNull();
  });

  it('--headless', () => {
    expect(parseCliArgs(['electron', '.', '--headless']).headless).toBe(true);
  });

  it('BPM_ESCRIME_HEADLESS=1', () => {
    expect(parseCliArgs(['electron', '.'], { BPM_ESCRIME_HEADLESS: '1' }).headless).toBe(true);
  });

  it('arguments inconnus ignorés', () => {
    expect(parseCliArgs(['app', '--no-sandbox', '--headlessly']).headless).toBe(false);
  });

  it('--batch-import <manifeste> implique --headless', () => {
    const o = parseCliArgs(['app', '--batch-import', '/tmp/j.json', '--dry-run']);
    expect(o).toMatchObject({ headless: true, batchImport: '/tmp/j.json', dryRun: true });
  });

  it('--batch-import=<manifeste>', () => {
    expect(parseCliArgs(['app', '--batch-import=/tmp/j.json']).batchImport).toBe('/tmp/j.json');
  });

  it('--mcp : serveur MCP activé pour cette exécution, port facultatif', () => {
    expect(parseCliArgs(['app', '--headless', '--mcp'])).toMatchObject({
      headless: true,
      mcp: true,
      mcpPort: null,
    });
    expect(parseCliArgs(['app', '--mcp-port=18067'])).toMatchObject({ mcp: true, mcpPort: 18067 });
    // Port hors bornes : ignoré, le MCP n'est pas activé par cette seule option
    expect(parseCliArgs(['app', '--mcp-port=80'])).toMatchObject({ mcp: false, mcpPort: null });
    expect(parseCliArgs(['app', '--mcpx']).mcp).toBe(false);
    expect(parseCliArgs(['app', '--mcp', '--mcp-write']).mcpWrite).toBe(true);
  });

  it('--mcp-print-config implique --headless', () => {
    expect(parseCliArgs(['app', '--mcp-print-config'])).toMatchObject({
      headless: true,
      mcpPrintConfig: true,
      mcp: false,
    });
  });

  it('--mcp-new-token : régénère puis affiche la configuration', () => {
    expect(parseCliArgs(['app', '--mcp-new-token'])).toMatchObject({
      headless: true,
      mcpPrintConfig: true,
      mcpNewToken: true,
    });
  });

  it('--batch-import sans valeur : ignoré', () => {
    expect(parseCliArgs(['app', '--batch-import', '--headless']).batchImport).toBeNull();
  });
});
