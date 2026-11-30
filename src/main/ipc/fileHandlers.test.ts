import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const handlers = new Map<string, (...args: any[]) => any>();

vi.mock('electron', () => ({
  app: { getAppPath: () => '/opt/app', getPath: () => '/tmp' },
  dialog: { showOpenDialog: vi.fn(), showSaveDialog: vi.fn() },
  ipcMain: { handle: (ch: string, fn: (...args: any[]) => any) => handlers.set(ch, fn) },
}));

import { dialog } from 'electron';
import { registerFileHandlers } from './fileHandlers';
import { authorizePath } from '../pathAuthorization';

describe('registerFileHandlers (#1341)', () => {
  beforeEach(() => {
    handlers.clear();
    registerFileHandlers({ getMainWindow: () => null });
  });

  it('enregistre les canaux file:* et dialog:*', () => {
    expect([...handlers.keys()].sort()).toEqual([
      'dialog:openFile',
      'dialog:pickDirectory',
      'dialog:saveFile',
      'file:writeContent',
    ]);
  });

  it('refuse d’écrire un chemin non autorisé par une boîte de dialogue (#1146)', async () => {
    await expect(handlers.get('file:writeContent')!({}, '/etc/passwd', 'x')).rejects.toThrow();
  });

  it('écrit des octets (fichier de données rendu par le contrat, ADR-0021) ou du texte', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-write-'));
    const bin = path.join(dir, 'a.bpm');
    const txt = path.join(dir, 'a.csv');
    authorizePath(bin, 'write');
    authorizePath(txt, 'write');
    await handlers.get('file:writeContent')!({}, bin, new Uint8Array([0, 255, 1]));
    await handlers.get('file:writeContent')!({}, txt, 'é;x');
    expect([...fs.readFileSync(bin)]).toEqual([0, 255, 1]);
    expect(fs.readFileSync(txt, 'utf-8')).toBe('é;x');
    await expect(handlers.get('file:writeContent')!({}, txt, { x: 1 })).rejects.toThrow();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('dialog:openFile texte : fichier lu en texte par le main, chemin autorisé en lecture (ADR-0021)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-open-txt-'));
    const file = path.join(dir, 'tireurs.csv');
    fs.writeFileSync(file, 'NOM;PRENOM\nDUPONT;Élise\n', 'utf-8');
    vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({ canceled: false, filePaths: [file] });
    const r = await handlers.get('dialog:openFile')!({}, { filters: [] });
    expect(r).toEqual({ filePath: file, content: 'NOM;PRENOM\nDUPONT;Élise\n' });
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('dialog:openFile binaire : octets bruts, option retirée du dialogue natif', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-open-'));
    const file = path.join(dir, 'tireurs.bpf');
    fs.writeFileSync(file, Buffer.from([80, 75, 3, 4]));
    vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({
      canceled: false,
      filePaths: [file],
    });
    const r = await handlers.get('dialog:openFile')!(
      {},
      { filters: [{ name: 'BPF', extensions: ['bpf'] }], binary: true }
    );
    expect([...r.bytes]).toEqual([80, 75, 3, 4]);
    expect(r.filePath).toBe(file);
    expect((vi.mocked(dialog.showOpenDialog).mock.calls[0] as unknown[])[1]).toEqual({
      filters: [{ name: 'BPF', extensions: ['bpf'] }],
    });
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('dialog:pickDirectory (docs/adr/0030) : chemin rendu, null si annulé, rien d’autre', async () => {
    vi.mocked(dialog.showOpenDialog).mockReset();
    vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({
      canceled: false,
      filePaths: ['/home/dt/Sauvegardes'],
    });
    await expect(handlers.get('dialog:pickDirectory')!({}, { title: 'Dossier' })).resolves.toBe(
      '/home/dt/Sauvegardes'
    );
    expect(vi.mocked(dialog.showOpenDialog).mock.calls[0]).toEqual([
      { properties: ['openDirectory', 'createDirectory'], title: 'Dossier' },
    ]);
    vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({ canceled: true, filePaths: [] });
    await expect(handlers.get('dialog:pickDirectory')!({}, undefined)).resolves.toBeNull();
    // Options du renderer filtrées : seul le titre passe
    vi.mocked(dialog.showOpenDialog).mockResolvedValueOnce({ canceled: true, filePaths: [] });
    await handlers.get('dialog:pickDirectory')!({}, { title: 3, properties: ['openFile'] });
    expect(vi.mocked(dialog.showOpenDialog).mock.calls[2]).toEqual([
      { properties: ['openDirectory', 'createDirectory'] },
    ]);
  });
});
