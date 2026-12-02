// @vitest-environment jsdom
/**
 * Tablette arbitre, mode « zones du corps » (/js/refereeBodyZones.js, #2530, docs/adr/0055) :
 * huit boutons par tireur, une lettre par touche, aucun effet sur le score ; bascule réservée à
 * l'entraînement ; zones reprises du serveur.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const zones = require('./js/refereeBodyZones.js') as {
  render: (app: App) => void;
  toggle: (app: App) => void;
  add: (app: App, fencer: string, code: string) => void;
  sync: (app: App, match: unknown) => void;
};

interface App {
  bodyZoneMode?: boolean;
  isTrainingMode: boolean;
  currentMatch: unknown;
  matchStatus: string;
  scoreA: number;
  scoreB: number;
  corpsA: string[];
  corpsB: string[];
  _effectiveFencer: (f: string) => string;
  broadcastUpdate: () => void;
  saveScore: () => void;
}

function app(over: Partial<App> = {}): App {
  return {
    isTrainingMode: true,
    currentMatch: { id: 'm1' },
    matchStatus: 'in_progress',
    scoreA: 3,
    scoreB: 1,
    corpsA: [],
    corpsB: [],
    _effectiveFencer: f => f,
    broadcastUpdate: vi.fn(),
    saveScore: vi.fn(),
    ...over,
  };
}

beforeEach(() => {
  (window as unknown as { T: (k: string) => string }).T = k => k;
  document.body.innerHTML = `
    <div class="fencers-container">
      <div id="fencer-a-box"><div class="score-buttons"></div></div>
      <div id="fencer-b-box"><div class="score-buttons"></div></div>
    </div>`;
});

describe('tablette : zones du corps (docs/adr/0055)', () => {
  it('huit boutons par tireur, alphabet B A M J C P T R', () => {
    zones.render(app());
    for (const side of ['a', 'b']) {
      const codes = [...document.querySelectorAll(`#body-zones-${side} .body-zone-btn`)].map(
        b => (b as HTMLElement).dataset.zone
      );
      expect(codes).toEqual(['B', 'A', 'M', 'J', 'C', 'P', 'T', 'R']);
    }
  });

  it('un clic ajoute une lettre au tireur, sans changer le score, et diffuse', () => {
    const a = app();
    zones.render(a);
    zones.toggle(a);
    (document.querySelector('#body-zones-a [data-zone="J"]') as HTMLElement).click();
    (document.querySelector('#body-zones-b [data-zone="T"]') as HTMLElement).click();
    expect(a.corpsA).toEqual(['J']);
    expect(a.corpsB).toEqual(['T']);
    expect([a.scoreA, a.scoreB]).toEqual([3, 1]);
    expect(a.broadcastUpdate).toHaveBeenCalledTimes(2);
  });

  it('côtés inversés : la zone va au tireur effectif', () => {
    const a = app({ _effectiveFencer: f => (f === 'A' ? 'B' : 'A') });
    zones.add(a, 'A', 'M');
    expect(a.corpsB).toEqual(['M']);
    expect(a.corpsA).toEqual([]);
  });

  it('ignoré sans combat, avant le début ou après la fin', () => {
    for (const over of [
      { currentMatch: null },
      { matchStatus: 'not_started' },
      { matchStatus: 'finished' },
    ]) {
      const a = app(over);
      zones.add(a, 'A', 'B');
      expect(a.corpsA).toEqual([]);
      expect(a.broadcastUpdate).not.toHaveBeenCalled();
    }
  });

  it('bascule visible en entraînement seulement ; le mode masque les boutons de points', () => {
    const a = app();
    zones.toggle(a);
    expect(
      (document.querySelector('#fencer-a-box .score-buttons') as HTMLElement).style.display
    ).toBe('none');
    expect((document.getElementById('btn-body-zone-mode') as HTMLElement).style.display).toBe('');
    zones.render(app({ isTrainingMode: false }));
    expect((document.getElementById('btn-body-zone-mode') as HTMLElement).style.display).toBe(
      'none'
    );
  });

  it('sync reprend les zones du serveur, sans combat → vides', () => {
    const a = app();
    zones.sync(a, { corpsA: ['B', 'J'], corpsB: ['R'] });
    expect([a.corpsA, a.corpsB]).toEqual([['B', 'J'], ['R']]);
    zones.sync(a, null);
    expect([a.corpsA, a.corpsB]).toEqual([[], []]);
  });
});
