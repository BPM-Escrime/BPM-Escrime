// @vitest-environment jsdom
/**
 * Module /js/salveAnimation.js : animation d'une salve (zones saisies dans l'ordre, ou deux zones au hasard),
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
  it('pickSalveZones : zone inférieure vers zone supérieure, jamais l’inverse', () => {
    expect(S.pickSalveZones(seq(0))).toEqual(['A', 'B']);
    expect(S.pickSalveZones(seq(0.5))).toEqual(['A', 'C']);
    expect(S.pickSalveZones(seq(0.99))).toEqual(['B', 'C']);
    for (let i = 0; i < 50; i++) expect(S.isValidSalve(S.pickSalveZones())).toBe(true);
  });

  it('isValidSalve : A→B, A→C, B→C seulement', () => {
    expect(S.isValidSalve(['A', 'B'])).toBe(true);
    expect(S.isValidSalve(['A', 'C'])).toBe(true);
    expect(S.isValidSalve(['B', 'C'])).toBe(true);
    expect(S.isValidSalve(['C', 'A'])).toBe(false);
    expect(S.isValidSalve(['B', 'A'])).toBe(false);
    expect(S.isValidSalve(['A', 'A'])).toBe(false);
    expect(S.isValidSalve(['A'])).toBe(false);
    expect(S.isValidSalve(undefined)).toBe(false);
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
      zones: ['A', 'C'],
      label: 'Salve',
      setTimeout: (f: () => void) => timers.push(f),
    });
    expect(o.dataset.side).toBe('right');
    expect(o.dataset.color).toBe('green');
    expect(o.classList.contains('salve-right')).toBe(true);
    const hits = o.querySelectorAll('.salve-hit');
    expect([...hits].map((h: Element) => h.getAttribute('data-zone'))).toEqual(['A', 'C']);
    expect(hits[0].classList.contains('salve-hit-1')).toBe(true);
    const chips = o.querySelectorAll('.salve-chip');
    expect([...chips].map((c: Element) => c.textContent)).toEqual(['A', 'C']);
    expect(o.querySelector('.salve-caption').textContent).toBe('SalveA→C');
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

  it('play : zones saisies jouées telles quelles, zone la plus haute retenue', () => {
    const timers: Array<[() => void, number]> = [];
    const o = S.play(document, {
      side: 'left',
      zones: ['B', 'A', 'C', 'A'],
      setTimeout: (f: () => void, ms: number) => timers.push([f, ms]),
    });
    expect(o.dataset.zones).toBe('BACA');
    expect(o.dataset.best).toBe('C');
    const hits = [...o.querySelectorAll('.salve-hit')] as SVGElement[];
    expect(hits.map(h => h.getAttribute('data-zone'))).toEqual(['B', 'A', 'C', 'A']);
    expect(hits.map(h => h.style.animationDelay)).toEqual(['0.35s', '0.87s', '1.39s', '1.91s']);
    expect(o.querySelector('.salve-caption').textContent).toBe('SalveB→A→C→A=C');
    expect(timers[0][1]).toBe(S.durationMs(4));
    expect(S.durationMs(4)).toBeGreaterThan(S.DURATION_MS);
    const kf = document.querySelector('style[data-bp="salve-strike"]')!.textContent!;
    expect(kf).toContain('@keyframes bp-salve-strike');
  });

  it('play : salve A puis B puis C, et salve d’une seule touche', () => {
    const abc = S.play(document, { side: 'left', zones: ['A', 'B', 'C'], setTimeout: () => 0 });
    expect(abc.dataset.zones).toBe('ABC');
    expect(abc.dataset.best).toBe('C');
    expect(abc.querySelector('.salve-best')).toBeNull(); // finit sur C : pas de rappel
    const one = S.play(document, { side: 'left', zones: ['B'], setTimeout: () => 0 });
    expect(one.dataset.zones).toBe('B');
    expect(one.querySelector('.salve-best')).toBeNull();
    expect(document.querySelectorAll('style[data-bp="salve-strike"]').length).toBe(1);
  });

  it('play : zones inconnues ignorées ; aucune → salve au hasard valable', () => {
    const o = S.play(document, {
      side: 'left',
      zones: ['X', 'Z'],
      rand: seq(0.99),
      setTimeout: () => undefined,
    });
    expect(o.dataset.zones).toBe('BC');
  });

  it('bestZone et cleanZones', () => {
    expect(S.bestZone(['B', 'A', 'C', 'A'])).toBe('C');
    expect(S.bestZone(['A', 'B', 'A'])).toBe('B');
    expect(S.bestZone([])).toBeNull();
    expect(S.bestZone(undefined)).toBeNull();
    expect(S.cleanZones(['A', 'Q', 'C'])).toEqual(['A', 'C']);
    expect(S.cleanZones(Array(12).fill('A')).length).toBe(S.MAX_ZONES);
  });

  it('play : tireur de gauche, rouge par défaut', () => {
    const o = S.play(document, { side: 'left', zones: ['A', 'B'], setTimeout: () => undefined });
    expect(o.dataset.color).toBe('red');
    expect(o.classList.contains('salve-left')).toBe(true);
  });

  it('play : la partie touchée s’allume à la couleur de la zone, à l’instant de la touche', () => {
    const o = S.play(document, { side: 'left', zones: ['B', 'C'], setTimeout: () => 0 });
    const glows = [...o.querySelectorAll('.salve-zone')] as SVGElement[];
    expect(glows.map(g => g.style.animationDelay)).toEqual(['0.35s', '0.87s']);
    expect(glows.map(g => (g.firstElementChild as SVGElement).getAttribute('fill'))).toEqual([
      'var(--tw-violet-500)',
      'var(--tw-pink-500)',
    ]);
    // Elle recule avec l'adversaire
    expect(glows.every(g => g.parentElement!.classList.contains('salve-foe'))).toBe(true);
  });

  it('play : parties allumées par zone, comme la table des zones du corps (ADR-0058)', () => {
    const o = S.play(document, { side: 'left', zones: ['A', 'B', 'C'], setTimeout: () => 0 });
    const parts = [...o.querySelectorAll('.salve-zone')].map(g =>
      [...(g as SVGElement).children].map(c => c.getAttribute('data-part'))
    );
    expect(parts).toEqual([
      ['main', 'manche'],
      ['bras', 'jambe'],
      ['tronc', 'tete'],
    ]);
  });
});
