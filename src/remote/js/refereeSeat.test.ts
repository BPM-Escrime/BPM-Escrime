// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createIdleWatch, IDLE_MS, join, install, showBlocked } = require('./refereeSeat.js');

describe('inactivité de la tablette (#2921)', () => {
  it('expire après 5 minutes sans action ; action ou chrono en marche relancent', () => {
    let now = 0;
    let busy = false;
    const watch = createIdleWatch(
      () => now,
      () => busy
    );
    expect(IDLE_MS).toBe(5 * 60 * 1000);
    now = IDLE_MS - 1;
    expect(watch.expired()).toBe(false);
    watch.activity();
    now += IDLE_MS - 1;
    expect(watch.expired()).toBe(false);
    busy = true;
    now += IDLE_MS;
    expect(watch.expired()).toBe(false);
    busy = false;
    now += IDLE_MS;
    expect(watch.expired()).toBe(true);
  });
});

const fakeWin = (search = '', training = false) => ({
  document,
  location: { search, reload: vi.fn() },
  T: (key: string) => key,
  fetch: vi.fn(async () => ({ json: async () => ({ training }) })),
  setInterval: vi.fn(),
  clearInterval: vi.fn(),
});

const fakeApp = () => ({
  arenaId: 'arena1',
  socket: { on: vi.fn(), off: vi.fn(), emit: vi.fn(), disconnect: vi.fn() },
});

describe('jonction de la piste (ADR-0101)', () => {
  it('arbitre : annonce son appareil', () => {
    const app = fakeApp();
    join(fakeWin(), app, 'scr_1');
    expect(app.socket.emit).toHaveBeenCalledWith('join_arena', {
      arenaId: 'arena1',
      role: 'referee',
      deviceId: 'scr_1',
    });
  });

  it('démo : spectatrice, sans verrou d’inactivité', async () => {
    const app = fakeApp();
    join(fakeWin('?demo=1'), app, 'scr_1');
    expect(app.socket.emit.mock.calls[0][1].role).toBe('spectator');
    expect(await install(fakeWin('?demo=1'), () => app)).toBe(false);
  });

  it('entraînement : pas de déconnexion pour inactivité', async () => {
    const win = fakeWin('', true);
    expect(await install(win, fakeApp)).toBe(false);
    expect(win.setInterval).not.toHaveBeenCalled();
  });

  it('refus : voile avec un bouton qui recharge la page', () => {
    document.body.innerHTML = '';
    const win = fakeWin();
    showBlocked(win, 'referee.seat_busy');
    expect(document.getElementById('seat-blocked')?.textContent).toContain('referee.seat_busy');
    document.querySelector('button')!.click();
    expect(win.location.reload).toHaveBeenCalled();
  });
});

describe('déconnexion d’elle-même (ADR-0101)', () => {
  it('après 5 minutes sans action : socket coupé et voile', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    const win = fakeWin();
    const app = fakeApp();
    expect(await install(win, () => app)).toBe(true);
    const tick = win.setInterval.mock.calls[0][0] as () => void;
    vi.advanceTimersByTime(IDLE_MS - 1);
    tick();
    expect(app.socket.disconnect).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    tick();
    expect(app.socket.disconnect).toHaveBeenCalled();
    expect(document.getElementById('seat-blocked')?.textContent).toContain('referee.seat_idle');
    vi.useRealTimers();
  });
});
