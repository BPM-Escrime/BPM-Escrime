import { describe, it, expect, vi } from 'vitest';

let template: any[] = [];

vi.mock('electron', () => ({
  app: { quit: vi.fn() },
  dialog: { showMessageBox: vi.fn() },
  shell: { openExternal: vi.fn() },
  Menu: {
    buildFromTemplate: (t: any[]) => {
      template = t;
      return {};
    },
    setApplicationMenu: vi.fn(),
  },
}));

import { createMenu } from './menu';

function build(forceSave = vi.fn()) {
  const send = vi.fn();
  const actions = {
    handleOpenFile: vi.fn(),
    saveGlobalBackup: vi.fn(async () => {}),
    handleSaveAs: vi.fn(),
    handleExport: vi.fn(),
    handleImport: vi.fn(),
    showAbout: vi.fn(),
    startRemoteScoreServer: vi.fn(),
    stopRemoteScoreServer: vi.fn(),
  };
  createMenu(
    {
      db: { forceSave },
      getMainWindow: () => ({ webContents: { send } }) as never,
      getAutoUpdater: () => null,
      actions,
    },
    'fr'
  );
  return { send, actions, forceSave };
}

const find = (items: any[], label: string): any => items.find(i => i.label === label);

describe('createMenu (#1341)', () => {
  it('construit un menu avec plusieurs sections', () => {
    build();
    expect(template.length).toBeGreaterThanOrEqual(4);
  });

  it('Ctrl+S force la sauvegarde et notifie le renderer', () => {
    const { send, forceSave, actions } = build();
    const save = template
      .flatMap(m => (Array.isArray(m.submenu) ? m.submenu : []))
      .find((i: any) => i.accelerator === 'CmdOrCtrl+S');
    save.click();
    expect(forceSave).toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith('menu:save');
    expect(actions.saveGlobalBackup).toHaveBeenCalled();
  });

  it('échec de sauvegarde : signale autosave:failed', () => {
    const { send } = build(
      vi.fn(() => {
        throw new Error('disque plein');
      })
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const save = template
      .flatMap(m => (Array.isArray(m.submenu) ? m.submenu : []))
      .find((i: any) => i.accelerator === 'CmdOrCtrl+S');
    save.click();
    expect(send).toHaveBeenCalledWith('autosave:failed');
    expect(find(template, 'x')).toBeUndefined();
  });

  it('aucun raccourci en double dans le menu (Ctrl+Maj+I)', () => {
    build();
    const seen = new Map<string, string>();
    const walk = (items: any[]) => {
      for (const i of items) {
        if (Array.isArray(i.submenu)) walk(i.submenu);
        if (!i.accelerator) continue;
        expect(seen.get(i.accelerator), `${i.accelerator} : ${i.label}`).toBeUndefined();
        seen.set(i.accelerator, i.label);
      }
    };
    walk(template);
    // Ctrl+Maj+I reste à « Signaler un problème » ; les outils de développement passent à F12
    expect(seen.has('CmdOrCtrl+Shift+I')).toBe(true);
    const items = template.flatMap(m => (Array.isArray(m.submenu) ? m.submenu : []));
    expect(items.find((i: any) => i.role === 'toggleDevTools').accelerator).toBe('F12');
  });

  it('Phase suivante : Ctrl+→ affiché, laissé à l’écran (pas de double saut)', () => {
    const { send } = build();
    const items = template.flatMap(m => (Array.isArray(m.submenu) ? m.submenu : []));
    const next = items.find((i: any) => i.accelerator === 'CmdOrCtrl+Right');
    expect(next.registerAccelerator).toBe(false);
    next.click();
    expect(send).toHaveBeenCalledWith('menu:next-phase');
  });

  it('Affichage : « Chorégraphies », sans épreuve ni club (ADR-0123)', () => {
    const { send } = build();
    const items = template.flatMap(m => (Array.isArray(m.submenu) ? m.submenu : []));
    items.find((i: any) => i.label === 'Chorégraphies').click();
    expect(send).toHaveBeenCalledWith('menu:choreographies');
  });

  it('Compétition : pas d’entrée « Ajouter un arbitre » (jamais branchée sur l’écran)', () => {
    build();
    const items = template.flatMap(m => (Array.isArray(m.submenu) ? m.submenu : []));
    expect(items.some((i: any) => i.label === 'Ajouter un arbitre')).toBe(false);
    expect(items.some((i: any) => i.label === 'Ajouter un tireur')).toBe(true);
  });
});
