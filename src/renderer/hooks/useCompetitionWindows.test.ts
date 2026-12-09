// @vitest-environment jsdom
/**
 * Multi-écrans (ADR-0061) : onglets et fenêtres de compétition détachées, raccordés aux
 * actions des onglets (retirer, fermer l'épreuve, ouvrir, supprimer).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { Competition } from '../../shared/types';
import type { OpenCompetition } from './useAppState';
import { useCompetitionWindows } from './useCompetitionWindows';

const fakeWindow = () => ({ closed: false, close: vi.fn(), focus: vi.fn(), postMessage: vi.fn() });
const comp = (id: string) => ({ id, title: `Épreuve ${id}` }) as unknown as Competition;
const open = (id: string, isDirty = false) =>
  ({ competition: comp(id), isDirty }) as OpenCompetition;
const closeMsg = (id: string) => ({ type: 'bpm:close-window', competitionId: id });
/** Croix de la fenêtre : beforeunload ; true si la fermeture est suspendue */
const tryClose = () => {
  const event = new Event('beforeunload', { cancelable: true });
  act(() => void window.dispatchEvent(event));
  return event.defaultPrevented;
};

describe('useCompetitionWindows', () => {
  let opened: ReturnType<typeof fakeWindow>[];
  beforeEach(() => {
    vi.useFakeTimers();
    opened = [];
    vi.spyOn(window, 'open').mockImplementation(() => {
      const w = fakeWindow();
      opened.push(w);
      return w as unknown as Window;
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'opener', { value: null, configurable: true });
  });

  const setup = (over: Partial<Parameters<typeof useCompetitionWindows>[0]> = {}) => {
    const p = {
      detachedId: null as string | null,
      view: 'competition',
      openCompetitions: [open('c1')],
      currentCompetition: comp('c1') as Competition | null,
      removeTab: vi.fn(),
      releaseCompetition: vi.fn(),
      selectCompetition: vi.fn(),
      openCompetitionById: vi.fn(async () => undefined),
      deleteCompetition: vi.fn(async () => undefined),
      markDirty: vi.fn(),
      confirm: vi.fn(async () => true),
      setCurrentCompetition: vi.fn(),
      onError: vi.fn(),
      ...over,
    };
    const hook = renderHook(props => useCompetitionWindows(props), { initialProps: p });
    return { p, hook };
  };

  it('Détacher : onglet retiré, épreuve non fermée (saisie distante continue)', () => {
    const { p, hook } = setup();
    act(() => hook.result.current.detachTab('c1'));
    expect(window.open).toHaveBeenCalledWith(
      expect.stringContaining('#detached=c1'),
      expect.any(String),
      expect.any(String)
    );
    expect(p.removeTab).toHaveBeenCalledWith('c1');
    expect(p.releaseCompetition).not.toHaveBeenCalled();
  });

  it('fenêtre refusée : onglet gardé, erreur affichée', () => {
    vi.mocked(window.open).mockReturnValueOnce(null);
    const { p, hook } = setup();
    act(() => hook.result.current.detachTab('c1'));
    expect(p.removeTab).not.toHaveBeenCalled();
    expect(p.onError).toHaveBeenCalledWith('app.detach_failed');
  });

  it('croix de la fenêtre détachée = croix de l’onglet : épreuve fermée', () => {
    const { p, hook } = setup();
    act(() => hook.result.current.detachTab('c1'));
    opened[0].closed = true;
    act(() => void vi.advanceTimersByTime(1000));
    expect(p.releaseCompetition).toHaveBeenCalledWith('c1');
  });

  it('Rattacher : l’onglet est rouvert dans la principale, épreuve non fermée', () => {
    const { p, hook } = setup();
    act(() => hook.result.current.detachTab('c1'));
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { type: 'bpm:attach-competition', competitionId: 'c1' },
          source: opened[0] as unknown as Window,
        })
      );
    });
    expect(opened[0].close).toHaveBeenCalled();
    expect(p.openCompetitionById).toHaveBeenCalledWith('c1');
    expect(p.releaseCompetition).not.toHaveBeenCalled();
    expect(p.markDirty).not.toHaveBeenCalled();
  });

  it('état « modifiée » transporté : détacher (adresse) puis rattacher (message)', async () => {
    const { p, hook } = setup({ openCompetitions: [open('c1', true)] });
    act(() => hook.result.current.detachTab('c1'));
    expect(window.open).toHaveBeenCalledWith(
      expect.stringContaining('#detached=c1&dirty=1'),
      expect.any(String),
      expect.any(String)
    );
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { type: 'bpm:attach-competition', competitionId: 'c1', dirty: true },
          source: opened[0] as unknown as Window,
        })
      );
    });
    expect(p.openCompetitionById).toHaveBeenCalledWith('c1');
    expect(p.markDirty).toHaveBeenCalledWith('c1');
  });

  it('accueil et palette : épreuve détachée → sa fenêtre au premier plan', async () => {
    const { p, hook } = setup();
    act(() => hook.result.current.detachTab('c1'));
    act(() => hook.result.current.selectCompetition(comp('c1')));
    await act(() => hook.result.current.openCompetitionById('c1'));
    expect(opened[0].focus).toHaveBeenCalledTimes(2);
    expect(p.selectCompetition).not.toHaveBeenCalled();
    expect(p.openCompetitionById).not.toHaveBeenCalled();
    // Épreuve non détachée : ouverture ordinaire
    act(() => hook.result.current.selectCompetition(comp('c2')));
    expect(p.selectCompetition).toHaveBeenCalledWith(comp('c2'));
  });

  it('suppression : la fenêtre de l’épreuve se ferme sans confirmation', async () => {
    const { p, hook } = setup();
    act(() => hook.result.current.detachTab('c1'));
    await act(() => hook.result.current.deleteCompetition('c1'));
    expect(opened[0].postMessage).toHaveBeenCalledWith(closeMsg('c1'), expect.any(String));
    expect(p.deleteCompetition).toHaveBeenCalledWith('c1');
    // Page pas encore chargée (demande sans réponse) : fermée quand même
    expect(opened[0].close).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(2000));
    expect(opened[0].close).toHaveBeenCalled();
  });

  it('fenêtre principale rechargée ou fermée : fenêtres détachées fermées sans confirmation', () => {
    const { hook } = setup();
    act(() => hook.result.current.detachTab('c1'));
    act(() => void window.dispatchEvent(new Event('pagehide')));
    expect(opened[0].postMessage).toHaveBeenCalledWith(closeMsg('c1'), expect.any(String));
  });

  it('« Enregistrer sous » : la fenêtre mise au premier plan annonce son épreuve', () => {
    const { p } = setup();
    expect(p.setCurrentCompetition).toHaveBeenLastCalledWith('c1');
    vi.mocked(p.setCurrentCompetition!).mockClear();
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(p.setCurrentCompetition).toHaveBeenCalledWith('c1');
  });

  it('navigateur (ADR-0060) : sans fonctions de bureau, rien n’est annoncé au main', () => {
    const { hook } = setup({ setCurrentCompetition: undefined });
    act(() => void window.dispatchEvent(new Event('focus')));
    act(() => hook.result.current.detachTab('c1'));
    expect(window.open).toHaveBeenCalled();
  });

  describe('fenêtre détachée', () => {
    const opener = () => {
      const main = fakeWindow();
      Object.defineProperty(window, 'opener', { value: main, configurable: true });
      return main;
    };

    it('ouvre son épreuve au démarrage', () => {
      const { p } = setup({ detachedId: 'c1', openCompetitions: [] });
      expect(p.openCompetitionById).toHaveBeenCalledWith('c1');
    });

    it('Rattacher : demande envoyée à la fenêtre principale', () => {
      const main = opener();
      const { hook } = setup({ detachedId: 'c1' });
      act(() => hook.result.current.attachToMain());
      expect(main.postMessage).toHaveBeenCalledWith(
        { type: 'bpm:attach-competition', competitionId: 'c1', dirty: false },
        expect.any(String)
      );
    });

    it('Rattacher une épreuve modifiée : état transmis, fermeture par la principale sans question', () => {
      const main = opener();
      const { p, hook } = setup({ detachedId: 'c1', openCompetitions: [open('c1', true)] });
      act(() => hook.result.current.attachToMain());
      expect(main.postMessage).toHaveBeenCalledWith(
        { type: 'bpm:attach-competition', competitionId: 'c1', dirty: true },
        expect.any(String)
      );
      expect(tryClose()).toBe(false);
      expect(p.confirm).not.toHaveBeenCalled();
    });

    it('croix de la fenêtre, épreuve modifiée : même confirmation que la croix de l’onglet', async () => {
      const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
      const { p } = setup({ detachedId: 'c1', openCompetitions: [open('c1', true)] });
      vi.mocked(p.confirm).mockResolvedValueOnce(false);
      // « Annuler » : la fenêtre reste
      expect(tryClose()).toBe(true);
      await act(async () => undefined);
      expect(p.confirm).toHaveBeenCalledWith(
        'Des modifications ne sont pas sauvegardées. Voulez-vous vraiment fermer cette compétition ?'
      );
      expect(close).not.toHaveBeenCalled();
      // Confirmée : la fenêtre se ferme (la principale ferme l'épreuve)
      expect(tryClose()).toBe(true);
      await act(async () => undefined);
      expect(close).toHaveBeenCalledTimes(1);
      expect(tryClose()).toBe(false);
    });

    it('croix de la fenêtre, épreuve non modifiée : fermée sans question', () => {
      const { p } = setup({ detachedId: 'c1' });
      expect(tryClose()).toBe(false);
      expect(p.confirm).not.toHaveBeenCalled();
    });

    it('fermeture demandée par la principale : sans confirmation ; autre émetteur ignoré', () => {
      const main = opener();
      const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
      setup({ detachedId: 'c1', openCompetitions: [open('c1', true)] });
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', { data: closeMsg('c1'), source: fakeWindow() as never })
        );
      });
      expect(close).not.toHaveBeenCalled();
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', { data: closeMsg('c1'), source: main as never })
        );
      });
      expect(close).toHaveBeenCalled();
      expect(tryClose()).toBe(false);
    });

    it('détachée depuis un onglet modifié : épreuve marquée modifiée', async () => {
      window.history.replaceState(null, '', '#detached=c1&dirty=1');
      try {
        const { p } = setup({ detachedId: 'c1', openCompetitions: [] });
        await act(async () => undefined);
        expect(p.markDirty).toHaveBeenCalledWith('c1');
      } finally {
        window.history.replaceState(null, '', '#');
      }
    });

    it('Rattacher sans fenêtre principale : erreur', () => {
      const { p, hook } = setup({ detachedId: 'c1' });
      act(() => hook.result.current.attachToMain());
      expect(p.onError).toHaveBeenCalledWith('app.attach_unavailable');
    });

    it('autre épreuve (compétition fille) : ouverte par la principale', async () => {
      const main = opener();
      const { p, hook } = setup({ detachedId: 'c1' });
      vi.mocked(p.openCompetitionById).mockClear();
      await act(() => hook.result.current.openCompetitionById('c2'));
      expect(main.postMessage).toHaveBeenCalledWith(
        { type: 'bpm:open-competition', competitionId: 'c2' },
        expect.any(String)
      );
      expect(p.openCompetitionById).not.toHaveBeenCalled();
    });

    it('autre épreuve sans fenêtre principale : jamais ouverte dans la fenêtre détachée', async () => {
      const { p, hook } = setup({ detachedId: 'c1' });
      vi.mocked(p.openCompetitionById).mockClear();
      await act(() => hook.result.current.openCompetitionById('c2'));
      expect(p.openCompetitionById).not.toHaveBeenCalled();
      expect(p.onError).toHaveBeenCalledWith('app.attach_unavailable');
    });

    it('épreuve fermée ou supprimée : la fenêtre se ferme', () => {
      const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
      const { p, hook } = setup({ detachedId: 'c1' });
      hook.rerender({ ...p, openCompetitions: [] });
      expect(close).toHaveBeenCalled();
    });
  });
});
