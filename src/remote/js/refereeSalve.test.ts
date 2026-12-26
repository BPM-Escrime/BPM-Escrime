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
w.T = (k: string) =>
  k === 'referee.salve' ? 'Salve' : k === 'referee.salve_end' ? 'Fin de salve' : k;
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
    salveRecording: null as unknown,
    scored: [] as Array<[string, number]>,
    showNotification: vi.fn(),
    socket: { emit: vi.fn() },
    addSalve(f: string) {
      R.add(this, f);
    },
    slotPoints: (n: number) => n,
    zoneLetter: (p: number) => (p === 1 ? 'A' : p === 3 ? 'B' : 'C'),
    // addScore de la tablette, réduit : la salve ouverte prend la touche (refereeAppBase.js)
    addScore(f: string, p: number) {
      if (R.record(this, f, this.zoneLetter(p))) return;
      this.scored.push([f, p]);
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
  it('Salve se place juste avant le bouton « CA » de la rangée des cartons', () => {
    const row = document.querySelector('#fencer-a-box .card-buttons')!;
    row.innerHTML = '<button id="btn-card-red-a"></button><button id="btn-ca-a"></button>';
    R.apply(makeApp());
    expect([...row.children].map(b => b.id)).toEqual(['btn-card-red-a', 'btn-salve-a', 'btn-ca-a']);
  });

  it('Salve ouvre la salve : « Fin de salve » clignote, rien n’est compté ni envoyé', () => {
    const app = makeApp();
    R.apply(app);
    const btn = document.getElementById('btn-salve-a')!;
    btn.click();
    expect(btn.classList.contains('salve-recording')).toBe(true);
    expect(btn.textContent).toBe('Fin de salve');
    expect((document.getElementById('btn-salve-b') as HTMLButtonElement).disabled).toBe(true);
    expect(app.salvesA).toBe(0);
    expect(app.socket.emit).not.toHaveBeenCalled();
  });

  it('B, A, C, A puis Fin de salve : marque C seulement, compte la salve, anime les 4 zones', () => {
    const app = makeApp();
    R.apply(app);
    const btn = document.getElementById('btn-salve-a')!;
    btn.click();
    [3, 1, 5, 1].forEach(p => app.addScore('A', p));
    expect(app.scored).toEqual([]);
    expect(btn.textContent).toBe('Fin de salve B A C A');
    btn.click();
    expect(app.scored).toEqual([['A', 5]]);
    expect(app.salvesA).toBe(1);
    expect(btn.classList.contains('salve-recording')).toBe(false);
    expect(btn.textContent).toBe('Salve 1');
    expect(app.socket.emit).toHaveBeenCalledWith('arena_control', {
      arenaId: 1,
      action: 'salve',
      fencer: 'A',
      zones: ['B', 'A', 'C', 'A'],
    });
    const o = document.getElementById(w.BPSalveAnimation.OVERLAY_ID as string)!;
    expect(o.dataset.side).toBe('left');
    expect(o.dataset.color).toBe('red');
    expect(o.dataset.zones).toBe('BACA');
    expect(o.dataset.best).toBe('C');
  });

  it('A puis B puis C : marque C ; les touches de l’adversaire restent normales', () => {
    const app = makeApp();
    R.apply(app);
    document.getElementById('btn-salve-b')!.click();
    app.addScore('A', 3); // adversaire : touche marquée
    [1, 3, 5].forEach(p => app.addScore('B', p));
    document.getElementById('btn-salve-b')!.click();
    expect(app.scored).toEqual([
      ['A', 3],
      ['B', 5],
    ]);
    expect(app.salvesB).toBe(1);
    const o = document.getElementById(w.BPSalveAnimation.OVERLAY_ID as string)!;
    expect(o.dataset.zones).toBe('ABC');
    expect(o.dataset.side).toBe('right');
  });

  it('CA seule dans la salve : marquée comme contre-attaque (passe en mort subite)', () => {
    const app = makeApp({ addScore: vi.fn() });
    R.apply(app);
    document.getElementById('btn-salve-a')!.click();
    R.record(app, 'A', 'A');
    document.getElementById('btn-salve-a')!.click();
    expect(app.addScore).toHaveBeenCalledWith('A', 1, { counterAttack: true });
  });

  it('salve vide : annulée, rien n’est compté', () => {
    const app = makeApp();
    R.apply(app);
    const btn = document.getElementById('btn-salve-a')!;
    btn.click();
    btn.click();
    expect(app.salvesA).toBe(0);
    expect(app.scored).toEqual([]);
    expect(app.socket.emit).not.toHaveBeenCalled();
    expect(document.getElementById(w.BPSalveAnimation.OVERLAY_ID as string)).toBeNull();
  });

  it('inversion : le bouton de droite compte pour A et anime à droite', () => {
    const app = makeApp({ swapped: true });
    document.getElementById('fencer-b-box')!.className = 'fencer-box red-side';
    R.apply(app);
    document.getElementById('btn-salve-b')!.click();
    app.addScore('B', 3);
    document.getElementById('btn-salve-b')!.click();
    expect(app.salvesA).toBe(1); // tireur A affiché à droite
    expect(app.scored).toEqual([['B', 3]]);
    const o = document.getElementById(w.BPSalveAnimation.OVERLAY_ID as string)!;
    expect(o.dataset.side).toBe('right');
    expect(o.dataset.color).toBe('red');
  });

  it('combat changé ou terminé : la salve ouverte est abandonnée', () => {
    const app = makeApp();
    R.apply(app);
    document.getElementById('btn-salve-a')!.click();
    R.sync(app, { id: 'm1', status: 'finished' });
    expect(app.salveRecording).toBeNull();
    expect(document.getElementById('btn-salve-a')!.classList.contains('salve-recording')).toBe(
      false
    );
  });

  it('combat non commencé : ni salve, ni animation', () => {
    const app = makeApp({ currentMatch: null });
    R.apply(app);
    document.getElementById('btn-salve-a')!.click();
    expect(app.salveRecording).toBeNull();
    expect(app.socket.emit).not.toHaveBeenCalled();
    expect(document.getElementById(w.BPSalveAnimation.OVERLAY_ID as string)).toBeNull();
  });

  it('animation désactivée (réglage du poste) : salve comptée et envoyée, sans animation', () => {
    const app = makeApp();
    R.apply(app, { salveAnimation: false });
    expect(app.salveAnimation).toBe(false);
    const btn = document.getElementById('btn-salve-a')!;
    btn.click();
    app.addScore('A', 3);
    btn.click();
    expect(app.scored).toEqual([['A', 3]]);
    expect(app.salvesA).toBe(1);
    expect(app.socket.emit).toHaveBeenCalledWith('arena_control', {
      arenaId: 1,
      action: 'salve',
      fencer: 'A',
      zones: ['B'],
    });
    expect(document.getElementById(w.BPSalveAnimation.OVERLAY_ID as string)).toBeNull();
  });
});
