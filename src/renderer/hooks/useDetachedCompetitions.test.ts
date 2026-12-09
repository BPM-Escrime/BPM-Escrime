// @vitest-environment jsdom
/**
 * Fenêtre principale : compétitions détachées (multi-écrans) — ouverture, rattachement,
 * fermeture par la croix de la fenêtre, premier plan.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDetachedCompetitions } from './useDetachedCompetitions';

const fakeWindow = () => ({ closed: false, close: vi.fn(), focus: vi.fn() });

describe('useDetachedCompetitions', () => {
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
  });

  const setup = () => {
    const params = { onAttach: vi.fn(), onClosed: vi.fn(), onOpen: vi.fn() };
    const hook = renderHook(() => useDetachedCompetitions(params));
    return { params, hook };
  };

  it('ouvre une fenêtre par épreuve, sur l’adresse détachée', () => {
    const { hook } = setup();
    act(() => void hook.result.current.detach('c1'));
    expect(window.open).toHaveBeenCalledWith(
      expect.stringContaining('#detached=c1'),
      'bpm-competition-c1',
      // Navigateur (mode serveur) : une fenêtre, pas un onglet
      expect.stringMatching(/^popup,width=\d+,height=\d+$/)
    );
    expect(hook.result.current.isDetached('c1')).toBe(true);
    // Seconde demande : premier plan, pas de seconde fenêtre
    act(() => void hook.result.current.detach('c1'));
    expect(window.open).toHaveBeenCalledTimes(1);
    expect(opened[0].focus).toHaveBeenCalled();
  });

  it('fenêtre bloquée : detach rend false', () => {
    vi.mocked(window.open).mockReturnValueOnce(null);
    const { hook } = setup();
    let ok = true;
    act(() => {
      ok = hook.result.current.detach('c1');
    });
    expect(ok).toBe(false);
    expect(hook.result.current.isDetached('c1')).toBe(false);
  });

  it('croix de la fenêtre : épreuve fermée', () => {
    const { hook, params } = setup();
    act(() => void hook.result.current.detach('c1'));
    opened[0].closed = true;
    act(() => void vi.advanceTimersByTime(1000));
    expect(params.onClosed).toHaveBeenCalledWith('c1');
    expect(hook.result.current.isDetached('c1')).toBe(false);
  });

  it('Rattacher : fenêtre fermée, épreuve rendue à la principale (pas de fermeture)', () => {
    const { hook, params } = setup();
    act(() => void hook.result.current.detach('c1'));
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { type: 'bpm:attach-competition', competitionId: 'c1' },
          source: opened[0] as unknown as Window,
        })
      );
    });
    expect(opened[0].close).toHaveBeenCalled();
    expect(params.onAttach).toHaveBeenCalledWith('c1', false);
    opened[0].closed = true;
    act(() => void vi.advanceTimersByTime(1000));
    expect(params.onClosed).not.toHaveBeenCalled();
  });

  it('ignore un message d’une fenêtre inconnue', () => {
    const { hook, params } = setup();
    act(() => void hook.result.current.detach('c1'));
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { type: 'bpm:attach-competition', competitionId: 'c1' },
          source: fakeWindow() as unknown as Window,
        })
      );
    });
    expect(params.onAttach).not.toHaveBeenCalled();
  });

  it('ouverture d’une autre épreuve demandée par une fenêtre détachée', () => {
    const { hook, params } = setup();
    act(() => void hook.result.current.detach('c1'));
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { type: 'bpm:open-competition', competitionId: 'c2' },
          source: opened[0] as unknown as Window,
        })
      );
    });
    expect(params.onOpen).toHaveBeenCalledWith('c2');
  });
});
