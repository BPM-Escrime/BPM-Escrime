import { describe, it, expect, vi } from 'vitest';
import type { ElectronAPI } from '../shared/types/preload';

let exposed: Record<string, unknown> = {};

vi.mock('electron', () => ({
  contextBridge: {
    exposeInMainWorld: (_name: string, api: Record<string, unknown>) => (exposed = api),
  },
  ipcRenderer: { on: vi.fn(), removeListener: vi.fn(), invoke: vi.fn(), send: vi.fn() },
}));

describe('préload : abonnements du menu natif (ADR-0030)', () => {
  it('plus d’onMenuAddReferee (amendement du 2026-12-13), les autres restent', async () => {
    await import('./preload');
    expect(exposed).not.toHaveProperty('onMenuAddReferee');
    expect(exposed).toHaveProperty('onMenuAddFencer');
    expect(exposed).toHaveProperty('onMenuNextPhase');
    // Les types du préload ne l'ont plus non plus
    // @ts-expect-error onMenuAddReferee retiré d'ElectronAPI
    const removed: ElectronAPI['onMenuAddReferee'] | undefined = undefined;
    expect(removed).toBeUndefined();
  });
});
