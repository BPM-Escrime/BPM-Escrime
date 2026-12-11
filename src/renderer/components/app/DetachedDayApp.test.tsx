// @vitest-environment jsdom
/**
 * Fenêtre détachée de l'onglet Salle (#2706, docs/adr/0067 §6) : bandeau « Rattacher »,
 * épreuve ouverte dans la fenêtre principale, fermeture demandée par la seule principale.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { act, render, screen, fireEvent } from '@testing-library/react';

const showToast = vi.fn();
vi.mock('../Toast', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('../../../features/dayRoom/components/DayRoomView', () => ({
  DayRoomView: ({
    dayId,
    onOpenCompetition,
  }: {
    dayId: string;
    onOpenCompetition: (id: string) => void;
  }) => (
    <button type="button" onClick={() => onOpenCompetition('c7')}>
      vue {dayId}
    </button>
  ),
}));
import { DetachedDayApp } from './DetachedDayApp';

describe('DetachedDayApp', () => {
  let opener: { closed: boolean; postMessage: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    opener = { closed: false, postMessage: vi.fn() };
    Object.defineProperty(window, 'opener', { value: opener, configurable: true });
    showToast.mockClear();
  });
  afterEach(() => {
    Object.defineProperty(window, 'opener', { value: null, configurable: true });
    vi.restoreAllMocks();
  });

  it('bandeau : titre Salle, rattacher envoie bpm:attach-day à la principale', () => {
    render(<DetachedDayApp dayId="d1" />);
    expect(document.title).toBe('dayRoom.tab — BPM - Escrime');
    expect(screen.getByText('vue d1')).toBeInTheDocument();
    fireEvent.click(screen.getByText('app.attach_window'));
    expect(opener.postMessage).toHaveBeenCalledWith(
      { type: 'bpm:attach-day', dayId: 'd1' },
      expect.any(String)
    );
  });

  it('épreuve demandée : ouverte dans la fenêtre principale ; principale absente : message', () => {
    render(<DetachedDayApp dayId="d1" />);
    fireEvent.click(screen.getByText('vue d1'));
    expect(opener.postMessage).toHaveBeenCalledWith(
      { type: 'bpm:open-competition', competitionId: 'c7' },
      expect.any(String)
    );
    opener.closed = true;
    fireEvent.click(screen.getByText('app.attach_window'));
    expect(showToast).toHaveBeenCalledWith('app.attach_unavailable', 'error');
  });

  it('bpm:close-day-window de la principale ferme la fenêtre ; autre émetteur ou journée : rien', () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => {});
    render(<DetachedDayApp dayId="d1" />);
    const send = (source: unknown, dayId: string) =>
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', {
            data: { type: 'bpm:close-day-window', dayId },
            source: source as Window,
          })
        );
      });
    send({}, 'd1');
    send(opener, 'd2');
    expect(close).not.toHaveBeenCalled();
    send(opener, 'd1');
    expect(close).toHaveBeenCalledTimes(1);
  });
});
