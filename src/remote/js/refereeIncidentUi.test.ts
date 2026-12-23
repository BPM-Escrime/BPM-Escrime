// @vitest-environment jsdom
/**
 * Mixin des incidents de la tablette (docs/adr/0105) : rétablissement et reprise.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'module';

const req = createRequire(import.meta.url);

type App = {
  incident: { motive: string; matchId?: string } | null;
  socket: { emit: ReturnType<typeof vi.fn>; on: ReturnType<typeof vi.fn> };
  restoreIncident(motive: string, matchId: string): void;
  resumeAfterIncident(): void;
  bindIncidentEvents(): void;
  dropIncidentOfOtherMatch(matchId: string): void;
};

let make: () => App;

beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  class Base {}
  g.RefereeAppBase = Base;
  g.BPRefereeIncident = req('./refereeIncident.js');
  g.T = (k: string) => k;
  g.escHtml = (s: string) => s;
  req('./refereeIncidentUi.js');
  make = () =>
    Object.assign(new Base() as unknown as App, {
      arenaId: 'arena1',
      incident: null,
      timerRunning: false,
      socket: { emit: vi.fn(), on: vi.fn() },
      showNotification: vi.fn(),
      startTimer: vi.fn(),
      pauseTimer: vi.fn(),
    });
});

describe('tablette : interruption rétablie puis levée (ADR-0105)', () => {
  it('motif reçu du serveur : bandeau rétabli, chrono à l’arrêt ; reprise envoyée', () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div id="incident-banner" hidden><span id="incident-banner-text"></span></div>'
    );
    const app = make() as App & { startTimer: ReturnType<typeof vi.fn> };
    app.bindIncidentEvents();
    const [event, handler] = app.socket.on.mock.calls[0];
    expect(event).toBe('arena:arena1:interruption');
    handler({ motive: 'material', matchId: 'm1' });
    expect(app.incident).toMatchObject({ motive: 'material', matchId: 'm1' });
    expect(document.getElementById('incident-banner')!.hidden).toBe(false);
    expect(app.startTimer).not.toHaveBeenCalled();

    app.resumeAfterIncident();
    expect(app.socket.emit).toHaveBeenCalledWith('arena_control', {
      arenaId: 'arena1',
      action: 'resume_incident',
    });
    expect(app.incident).toBeNull();
  });

  it('autre combat ouvert : suspension abandonnée', () => {
    const app = make();
    app.restoreIncident('other', 'm1');
    app.dropIncidentOfOtherMatch('m1');
    expect(app.incident).not.toBeNull();
    app.dropIncidentOfOtherMatch('m2');
    expect(app.incident).toBeNull();
  });
});
