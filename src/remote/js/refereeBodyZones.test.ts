// @vitest-environment jsdom
/**
 * Module /js/refereeBodyZones.js (docs/adr/0055, docs/adr/0058) : un clic sur une zone du corps
 * marque la touche de la zone A / B / C correspondante et compte la zone.
 */
import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'module';
import {
  BODY_ZONE_CODES,
  BODY_ZONE_INPUT_CODES,
  BODY_ZONE_TOUCH,
  bodyZoneSlot,
  bodyZoneInputCodes,
} from '../../shared/domain/club/bodyZones';

const req = createRequire(import.meta.url);
const w = window as unknown as Record<string, unknown>;
w.T = (k: string) => k;
const Z = req('./refereeBodyZones.js');

function makeApp(over: Record<string, unknown> = {}) {
  return {
    arenaId: 1,
    scoreA: 0,
    scoreB: 0,
    cardsA: [],
    cardsB: [],
    touchesA: [] as string[],
    touchesB: [] as string[],
    isModernFencing: false,
    customScoring: null as unknown,
    accept: true,
    socket: { emit: vi.fn() },
    _effectiveFencer: (f: string) => f,
    slotPoints: (n: number) => n,
    // addScore de la tablette, réduit (refereeAppBase.js) : vrai si la touche est prise
    addScore(f: string, p: number) {
      if (!this.accept) return false;
      if (f === 'A') this.scoreA += p;
      else this.scoreB += p;
      return true;
    },
    ...over,
  };
}

describe('refereeBodyZones.js', () => {
  it('boutons de la tablette = zones saisies du domaine, même zone de touche', () => {
    const codes = Z.ZONES.map((z: string[]) => z[0]);
    expect(codes).toEqual([...BODY_ZONE_INPUT_CODES]);
    for (const [code, , touch] of Z.ZONES) {
      expect(touch).toBe(BODY_ZONE_TOUCH[code as keyof typeof BODY_ZONE_TOUCH]);
    }
  });

  it('points = bodyZoneSlot du domaine, pour chaque code et chaque mode', () => {
    for (const olympic of [false, true]) {
      for (const code of [...BODY_ZONE_CODES, 'X']) {
        const app = makeApp({ isModernFencing: olympic });
        const expected = BODY_ZONE_INPUT_CODES.includes(code as never)
          ? bodyZoneSlot(code, olympic)
          : null;
        expect(Z.pointsOf(app, code)).toBe(expected);
      }
    }
  });

  it('main et manche → +1, bras et jambe → +3, tronc et tête → +5', () => {
    for (const [code, pts] of [
      ['M', 1],
      ['H', 1],
      ['B', 3],
      ['J', 3],
      ['R', 5],
      ['T', 5],
    ] as const) {
      const app = makeApp();
      Z.add(app, 'A', code);
      expect(app.scoreA).toBe(pts);
    }
  });

  it('la zone est comptée et envoyée à l’arène avec la touche', () => {
    const app = makeApp();
    Z.sync(app, null);
    Z.add(app, 'B', 'T');
    expect(app.scoreB).toBe(5);
    const payload = app.socket.emit.mock.calls[0][1];
    expect(payload.corpsB).toEqual(['T']);
    expect(payload.scoreB).toBe(5);
  });

  it('touche refusée par addScore : ni zone ni envoi', () => {
    const app = makeApp({ accept: false });
    Z.sync(app, null);
    Z.add(app, 'A', 'B');
    expect(app.socket.emit).not.toHaveBeenCalled();
  });

  it('olympique sans barème : toute zone vaut 1', () => {
    const app = makeApp({ isModernFencing: true });
    Z.add(app, 'A', 'T');
    expect(app.scoreA).toBe(1);
  });

  it('code inconnu ou retiré (avant-bras) : rien', () => {
    const app = makeApp();
    Z.add(app, 'A', 'A');
    Z.add(app, 'A', 'X');
    expect(app.scoreA).toBe(0);
  });

  it('manche du sabre : refusée et masquée en épée, fleuret, sabre ; gardée au Sabre Laser (#2559)', () => {
    for (const weapon of ['E', 'F', 'S', 'L', 'C']) {
      const codes = Z.ZONES.map((z: string[]) => z[0]).filter(
        (c: string) => Z.pointsOf(makeApp({ weapon }), c) !== null
      );
      expect(codes).toEqual([...bodyZoneInputCodes(weapon)]);
    }
    expect(bodyZoneInputCodes('E')).not.toContain('H');
    expect(bodyZoneInputCodes('L')).toContain('H');

    document.body.innerHTML =
      '<div><div class="fencers-container"><div id="fencer-a-box"></div></div></div>';
    const hilt = () => document.querySelector<HTMLElement>('[data-zone="H"]')!;
    Z.render(makeApp({ weapon: 'S', bodyZoneMode: true }));
    expect(hilt().style.display).toBe('none');
    Z.render(makeApp({ weapon: 'L', bodyZoneMode: true }));
    expect(hilt().style.display).toBe('');
  });
});
