// @vitest-environment jsdom
/**
 * Module /js/refereeSalve.js : le clic sur Salve compte la salve et joue l'animation
 * du côté et à la couleur du tireur du bouton (salveAnimation.js).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createRequire } from 'module';

const req = createRequire(import.meta.url);
const w = window as unknown as Record<string, unknown>;
w.BPRefereeScoring = req('./refereeScoring.js');
w.BPSalveAnimation = req('./salveAnimation.js');
w.T = (k: string) => (k === 'referee.salve' ? 'Salve' : k);
const R = req('./refereeSalve.js');

function makeApp(over: Record<string, unknown> = {}) {
  return {
    isLaserSabre: true,
    isTrainingMode: true,
    currentMatch: { id: 'm1' },
    matchStatus: 'running',
    arenaId: 1,
    salvesA: 0,
    salvesB: 0,
    swapped: false,
    _effectiveFencer(f: string) {
      return this.swapped ? (f === 'A' ? 'B' : 'A') : f;
    },
    showNotification: vi.fn(),
    socket: { emit: vi.fn() },
    addSalve(f: string) {
      R.add(this, f);
    },
    ...over,
  };
}

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML =
    '<div id="fencer-a-box" class="fencer-box red-side"><div class="card-buttons"></div></div>' +
    '<div id="fencer-b-box" class="fencer-box green-side"><div class="card-buttons"></div></div>';
});

describe('refereeSalve.js', () => {
  it('clic sur Salve du tireur de gauche : compte et anime à gauche, en rouge', () => {
    const app = makeApp();
    R.apply(app);
    document.getElementById('btn-salve-a')!.click();
    expect(app.salvesA).toBe(1);
    expect(app.socket.emit).toHaveBeenCalledWith('arena_control', {
      arenaId: 1,
      action: 'salve',
      fencer: 'A',
    });
    const o = document.getElementById(w.BPSalveAnimation.OVERLAY_ID as string)!;
    expect(o.dataset.side).toBe('left');
    expect(o.dataset.color).toBe('red');
  });

  it('inversion : le bouton de droite anime à droite, à la couleur de sa boîte', () => {
    const app = makeApp({ swapped: true });
    document.getElementById('fencer-b-box')!.className = 'fencer-box red-side';
    R.apply(app);
    document.getElementById('btn-salve-b')!.click();
    expect(app.salvesA).toBe(1); // tireur A affiché à droite
    const o = document.getElementById(w.BPSalveAnimation.OVERLAY_ID as string)!;
    expect(o.dataset.side).toBe('right');
    expect(o.dataset.color).toBe('red');
  });

  it('combat non commencé : ni salve, ni animation', () => {
    const app = makeApp({ currentMatch: null });
    R.apply(app);
    document.getElementById('btn-salve-a')!.click();
    expect(app.socket.emit).not.toHaveBeenCalled();
    expect(document.getElementById(w.BPSalveAnimation.OVERLAY_ID as string)).toBeNull();
  });
});
