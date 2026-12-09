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
const open = (id: string) => ({ competition: comp(id), isDirty: false }) as OpenCompetition;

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

  it('suppression : la fenêtre de l’épreuve se ferme', async () => {
    const { p, hook } = setup();
    act(() => hook.result.current.detachTab('c1'));
    await act(() => hook.result.current.deleteCompetition('c1'));
    expect(opened[0].close).toHaveBeenCalled();
    expect(p.deleteCompetition).toHaveBeenCalledWith('c1');
  });

  it('fenêtre principale rechargée ou fermée : fenêtres détachées fermées', () => {
    const { hook } = setup();
    act(() => hook.result.current.detachTab('c1'));
    act(() => void window.dispatchEvent(new Event('pagehide')));
    expect(opened[0].close).toHaveBeenCalled();
  });

  it('« Enregistrer sous » : la fenêtre mise au premier plan annonce son épreuve', () => {
    const { p } = setup();
    expect(p.setCurrentCompetition).toHaveBeenLastCalledWith('c1');
    vi.mocked(p.setCurrentCompetition!).mockClear();
    act(() => void window.dispatchEvent(new Event('focus')));
    expect(p.setCurrentCompetition).toHaveBeenCalledWith('c1');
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
        { type: 'bpm:attach-competition', competitionId: 'c1' },
        expect.any(String)
      );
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

    it('épreuve fermée ou supprimée : la fenêtre se ferme', () => {
      const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
      const { p, hook } = setup({ detachedId: 'c1' });
      hook.rerender({ ...p, openCompetitions: [] });
      expect(close).toHaveBeenCalled();
    });
  });
});
