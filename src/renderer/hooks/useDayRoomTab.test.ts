// @vitest-environment jsdom
/**
 * Onglet Salle côté fenêtre principale (#2706, docs/adr/0067 §6) : un onglet à la fois,
 * détachement par `#detached-day=<id>`, rattachement et épreuve demandée par la seule fenêtre
 * ouverte ici, croix de la fenêtre sans réouverture de l'onglet.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useDayRoomTab } from './useDayRoomTab';

function fakeWindow() {
  return { closed: false, focus: vi.fn(), close: vi.fn(), postMessage: vi.fn() };
}

describe('useDayRoomTab', () => {
  let opened: ReturnType<typeof fakeWindow>;
  let open: ReturnType<typeof vi.fn>;
  const params = {
    showDay: vi.fn(),
    showHome: vi.fn(),
    isDayShown: () => true,
    openCompetition: vi.fn(),
    onError: vi.fn(),
  };

  beforeEach(() => {
    opened = fakeWindow();
    open = vi.fn(() => opened);
    vi.stubGlobal('open', open);
    vi.clearAllMocks();
  });
  afterEach(() => vi.unstubAllGlobals());

  const send = (source: unknown, data: unknown) =>
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data, source: source as Window }));
    });

  it('ouvre l’onglet Salle, un seul à la fois', () => {
    const { result } = renderHook(() => useDayRoomTab(params));
    act(() => result.current.openDay({ id: 'd1', name: 'Samedi' }));
    act(() => result.current.openDay({ id: 'd2', name: 'Dimanche' }));
    expect(result.current.dayTab).toEqual({ id: 'd2', name: 'Dimanche' });
    expect(params.showDay).toHaveBeenCalledTimes(2);
    act(() => result.current.closeDay());
    expect(result.current.dayTab).toBeNull();
    expect(params.showHome).toHaveBeenCalled();
  });

  it('détacher : fenêtre #detached-day=<id>, onglet retiré ; rattacher le rouvre', () => {
    const { result } = renderHook(() => useDayRoomTab(params));
    act(() => result.current.openDay({ id: 'd1', name: 'Samedi' }));
    act(() => result.current.detachDay());
    expect(String(open.mock.calls[0][0])).toMatch(/#detached-day=d1$/);
    expect(open.mock.calls[0][1]).toBe('bpm-day-d1');
    expect(result.current.dayTab).toBeNull();

    // Autre émetteur : ignoré
    send(fakeWindow(), { type: 'bpm:attach-day', dayId: 'd1' });
    expect(result.current.dayTab).toBeNull();

    send(opened, { type: 'bpm:open-competition', competitionId: 'c9' });
    expect(params.openCompetition).toHaveBeenCalledWith('c9');

    send(opened, { type: 'bpm:attach-day', dayId: 'd1' });
    expect(opened.close).toHaveBeenCalled();
    expect(result.current.dayTab).toEqual({ id: 'd1', name: 'Samedi' });
  });

  it('journée déjà détachée : sa fenêtre au premier plan, pas d’onglet', () => {
    const { result } = renderHook(() => useDayRoomTab(params));
    act(() => result.current.openDay({ id: 'd1', name: 'Samedi' }));
    act(() => result.current.detachDay());
    act(() => result.current.openDay({ id: 'd1', name: 'Samedi' }));
    expect(opened.focus).toHaveBeenCalled();
    expect(result.current.dayTab).toBeNull();
  });

  it('une seule fenêtre Salle : détacher une autre journée ferme la première', () => {
    const first = opened;
    const second = fakeWindow();
    const { result } = renderHook(() => useDayRoomTab(params));
    act(() => result.current.openDay({ id: 'd1', name: 'Samedi' }));
    act(() => result.current.detachDay());
    open.mockReturnValue(second);
    act(() => result.current.openDay({ id: 'd2', name: 'Dimanche' }));
    act(() => result.current.detachDay());
    expect(first.postMessage).toHaveBeenCalledWith(
      { type: 'bpm:close-day-window', dayId: 'd1' },
      expect.any(String)
    );
    expect(open.mock.calls[1][1]).toBe('bpm-day-d2');
    // La première fenêtre n'est plus écoutée
    send(first, { type: 'bpm:attach-day', dayId: 'd1' });
    expect(result.current.dayTab).toBeNull();
  });

  it('fenêtre principale rechargée ou fermée : bpm:close-day-window', () => {
    const { result } = renderHook(() => useDayRoomTab(params));
    act(() => result.current.openDay({ id: 'd1', name: 'Samedi' }));
    act(() => result.current.detachDay());
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(opened.postMessage).toHaveBeenCalledWith(
      { type: 'bpm:close-day-window', dayId: 'd1' },
      expect.any(String)
    );
  });

  it('croix de la fenêtre Salle : rien à confirmer, l’onglet n’est pas rouvert', () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useDayRoomTab(params));
      act(() => result.current.openDay({ id: 'd1', name: 'Samedi' }));
      act(() => result.current.detachDay());
      params.showDay.mockClear();
      opened.closed = true;
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(result.current.dayTab).toBeNull();
      expect(params.showDay).not.toHaveBeenCalled();
      // Rouvrir ensuite : un onglet, pas la fenêtre fermée
      act(() => result.current.openDay({ id: 'd1', name: 'Samedi' }));
      expect(opened.focus).not.toHaveBeenCalled();
      expect(result.current.dayTab).toEqual({ id: 'd1', name: 'Samedi' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('fenêtre refusée : message d’erreur, onglet gardé', () => {
    open.mockReturnValue(null);
    const { result } = renderHook(() => useDayRoomTab(params));
    act(() => result.current.openDay({ id: 'd1', name: 'Samedi' }));
    act(() => result.current.detachDay());
    expect(params.onError).toHaveBeenCalledWith('app.detach_failed');
    expect(result.current.dayTab).toEqual({ id: 'd1', name: 'Samedi' });
  });
});
