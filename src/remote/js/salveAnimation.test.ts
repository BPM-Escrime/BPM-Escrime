// @vitest-environment jsdom
/**
 * Module /js/salveAnimation.js : animation d'une salve (deux touches sur deux zones différentes),
 * du côté et à la couleur du tireur qui salve.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'module';

const req = createRequire(import.meta.url);
const S = req('./salveAnimation.js');

const seq = (...v: number[]) => {
  let i = 0;
  return () => v[i++ % v.length];
};

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('salveAnimation.js', () => {
  it('pickSalveZones : deux zones différentes, toujours', () => {
    expect(S.pickSalveZones(seq(0, 0))).toEqual(['A', 'B']);
    expect(S.pickSalveZones(seq(0.99, 0.99))).toEqual(['C', 'B']);
    expect(S.pickSalveZones(seq(0.5, 0))).toEqual(['B', 'A']);
    for (let i = 0; i < 50; i++) {
      const [a, b] = S.pickSalveZones();
      expect(S.ZONES).toContain(a);
      expect(S.ZONES).toContain(b);
      expect(a).not.toBe(b);
    }
  });

  it('salveSide : côté du tireur qui salve selon la position de A', () => {
    expect(S.salveSide('A', true)).toBe('left');
    expect(S.salveSide('B', true)).toBe('right');
    expect(S.salveSide('A', false)).toBe('right');
    expect(S.salveSide('B', false)).toBe('left');
  });

  it('sideColor : couleur de la boîte du tireur, sinon rouge à gauche', () => {
    const el = document.createElement('div');
    el.className = 'fencer-box green-side';
    expect(S.sideColor(el, 'left')).toBe('green');
    el.className = 'fencer-box red-side';
    expect(S.sideColor(el, 'right')).toBe('red');
    expect(S.sideColor(null, 'left')).toBe('red');
    expect(S.sideColor(null, 'right')).toBe('green');
  });

  it('bladeTo : la lame atteint chaque zone', () => {
    for (const z of S.ZONES) {
      const b = S.bladeTo(z);
      expect(Number.isFinite(b.angle)).toBe(true);
      expect(b.scale).toBeGreaterThan(0.5);
    }
  });

  it('play : overlay du côté et à la couleur du tireur, deux touches dans l’ordre, retiré', () => {
    const timers: Array<() => void> = [];
    const o = S.play(document, {
      side: 'right',
      color: 'green',
      zones: ['C', 'A'],
      label: 'Salve',
      setTimeout: (f: () => void) => timers.push(f),
    });
    expect(o.dataset.side).toBe('right');
    expect(o.dataset.color).toBe('green');
    expect(o.classList.contains('salve-right')).toBe(true);
    const hits = o.querySelectorAll('.salve-hit');
    expect([...hits].map((h: Element) => h.getAttribute('data-zone'))).toEqual(['C', 'A']);
    expect(hits[0].classList.contains('salve-hit-1')).toBe(true);
    const chips = o.querySelectorAll('.salve-chip');
    expect([...chips].map((c: Element) => c.textContent)).toEqual(['C', 'A']);
    expect(o.querySelector('.salve-caption').textContent).toBe('SalveC→A');
    expect(o.querySelector('.salve-blade:not(.salve-trail) line').style.stroke).toBe(
      'var(--green-500)'
    );
    // Pastilles hors miroir : x reporté du côté droit
    const badge = o.querySelector('.salve-badge[data-zone="C"] text');
    expect(Number(badge.getAttribute('x'))).toBe(200 - S.TARGETS.C.x - 14);
    expect(document.querySelectorAll('style[data-bp="salve-anim"]').length).toBe(1);
    S.play(document, { side: 'left', setTimeout: () => undefined });
    expect(document.querySelectorAll(`#${S.OVERLAY_ID}`).length).toBe(1);
    expect(document.querySelectorAll('style[data-bp="salve-anim"]').length).toBe(1);
    timers[0]();
    expect(document.getElementById(S.OVERLAY_ID)).not.toBeNull(); // la nouvelle reste
  });

  it('play : tireur de gauche, rouge par défaut', () => {
    const o = S.play(document, { side: 'left', zones: ['A', 'B'], setTimeout: () => undefined });
    expect(o.dataset.color).toBe('red');
    expect(o.classList.contains('salve-left')).toBe(true);
  });
});
