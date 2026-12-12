import * as path from 'path';
import { describe, it, expect, vi } from 'vitest';

const showSaveDialog = vi.fn();
const showOpenDialog = vi.fn();
const showMessageBox = vi.fn(async () => ({ response: 0 }));

vi.mock('electron', () => ({
  dialog: {
    showSaveDialog: (...a: unknown[]) => showSaveDialog(...a),
    showOpenDialog: (...a: unknown[]) => showOpenDialog(...a),
    showErrorBox: vi.fn(),
    showMessageBox: (...a: unknown[]) => showMessageBox(...(a as [])),
  },
}));

import { createMenuActions } from './menuActions';

function setup(
  competition: { title: string; settings?: { backupDir?: string } } | null,
  dirs: {
    getBackupDir?: () => string;
    getCompetitionBackupDir?: (id: string) => string | null;
    isClientStation?: () => boolean;
  } = {}
) {
  const send = vi.fn();
  const win = { webContents: { send } } as never;
  const db = {
    getCompetition: vi.fn(() => competition),
    exportCompetitionToFile: vi.fn(async () => {}),
    exportToFile: vi.fn(async () => {}),
    mergeFromFile: vi.fn(async () => ['c9']),
  };
  const actions = createMenuActions({ db: db as never, getMainWindow: () => win, ...dirs });
  return { send, db, actions };
}

describe('createMenuActions (#1341)', () => {
  it('handleExport relaie le format au renderer', async () => {
    const { send, actions } = setup(null);
    await actions.handleExport('csv');
    expect(send).toHaveBeenCalledWith('menu:export', 'csv');
  });

  it('showAbout prévient le renderer', () => {
    const { send, actions } = setup(null);
    actions.showAbout();
    expect(send).toHaveBeenCalledWith('menu:show-about');
  });

  it('« Enregistrer sous » exporte la compétition courante, nom de fichier assaini', async () => {
    const { db, send, actions } = setup({ title: 'Open: <Paris>/2026' });
    actions.setCurrentCompetitionId('c1');
    showSaveDialog.mockResolvedValue({ canceled: false, filePath: '/tmp/x.bpm' });
    await actions.handleSaveAs();
    expect(showSaveDialog.mock.calls[0][1].defaultPath).toBe('Open-Paris-2026.bpm');
    expect(db.exportCompetitionToFile).toHaveBeenCalledWith('c1', '/tmp/x.bpm');
    // Plus d'avis file:saved : le chemin ne va pas au renderer (ADR-0030)
    expect(send).not.toHaveBeenCalled();
  });

  it('« Enregistrer sous » propose le dossier de sauvegarde de l’épreuve, sinon celui du poste (ADR-0030)', async () => {
    const own = setup(
      // Ancien réglage de l'épreuve : ignoré, le dossier vient du poste (ADR-0030)
      { title: 'Open Paris', settings: { backupDir: '/ancien' } },
      { getBackupDir: () => '/poste', getCompetitionBackupDir: () => '/epreuve' }
    );
    own.actions.setCurrentCompetitionId('c1');
    showSaveDialog.mockReset().mockResolvedValue({ canceled: true });
    await own.actions.handleSaveAs();
    expect(showSaveDialog.mock.calls[0][1].defaultPath).toBe(
      path.join('/epreuve', 'Open-Paris.bpm')
    );

    const station = setup(
      // Ancien réglage de l'épreuve : ignoré, le dossier vient du poste (ADR-0030)
      { title: 'Open Paris', settings: { backupDir: '/ancien' } },
      { getBackupDir: () => '/poste', getCompetitionBackupDir: () => null }
    );
    station.actions.setCurrentCompetitionId('c1');
    await station.actions.handleSaveAs();
    expect(showSaveDialog.mock.calls[1][1].defaultPath).toBe(path.join('/poste', 'Open-Paris.bpm'));
  });

  it('sans compétition courante : export global, nom daté', async () => {
    const { db, actions } = setup(null);
    showSaveDialog.mockReset().mockResolvedValue({ canceled: false, filePath: '/tmp/g.bpm' });
    await actions.handleSaveAs();
    expect(showSaveDialog.mock.calls[0][1].defaultPath).toMatch(
      /BPM-Escrime_\d{4}-\d{2}-\d{2}\.bpm$/
    );
    expect(db.exportToFile).toHaveBeenCalledWith('/tmp/g.bpm');
  });

  it('poste client : épreuve du serveur → indication, ni export ni base locale (#2725)', async () => {
    const { db, actions } = setup(null, { isClientStation: () => true });
    actions.setCurrentCompetitionId('du-serveur');
    showSaveDialog.mockReset();
    showMessageBox.mockClear();
    await actions.handleSaveAs();
    expect(showMessageBox).toHaveBeenCalledTimes(1);
    expect(showSaveDialog).not.toHaveBeenCalled();
    expect(db.exportToFile).not.toHaveBeenCalled();
    expect(db.exportCompetitionToFile).not.toHaveBeenCalled();
  });

  it('poste client sans épreuve affichée : base locale enregistrée, comme un poste seul', async () => {
    const { db, actions } = setup(null, { isClientStation: () => true });
    showSaveDialog.mockReset().mockResolvedValue({ canceled: false, filePath: '/tmp/l.bpm' });
    await actions.handleSaveAs();
    expect(db.exportToFile).toHaveBeenCalledWith('/tmp/l.bpm');
  });
});
