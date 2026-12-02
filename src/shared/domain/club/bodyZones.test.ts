import { describe, expect, it } from 'vitest';
import {
  BODY_ZONE_INPUT_CODES,
  MAX_BODY_ZONES,
  addBodyZones,
  bodyZoneSlot,
  bodyZoneTouch,
  bodyZonesString,
  emptyBodyZoneCounts,
  isBodyZoneCode,
} from './bodyZones';

describe('zones du corps (docs/adr/0055)', () => {
  it('alphabet fermé : neuf lettres reconnues, anciennes zones comprises', () => {
    for (const z of ['B', 'A', 'M', 'J', 'C', 'P', 'T', 'R', 'H'])
      expect(isBodyZoneCode(z)).toBe(true);
    for (const z of ['a', 'Z', 'X', 'S', '', 1, null]) expect(isBodyZoneCode(z)).toBe(false);
  });

  it('saisie : bras, jambe, main, manche du sabre, tronc, tête', () => {
    expect([...BODY_ZONE_INPUT_CODES]).toEqual(['B', 'J', 'M', 'H', 'R', 'T']);
  });

  it('palier (ADR-0058) : A → 1, B → 3, C → 5 ; olympique sans barème → 1', () => {
    expect(['H', 'B', 'T'].map(z => bodyZoneSlot(z, false))).toEqual([1, 3, 5]);
    expect(['H', 'B', 'T'].map(z => bodyZoneSlot(z, true))).toEqual([1, 1, 1]);
    expect(bodyZoneSlot('X', false)).toBeNull();
  });

  it('zone de touche (ADR-0058) : main, manche → A ; bras, jambe → B ; tronc, tête → C', () => {
    expect(['M', 'H'].map(bodyZoneTouch)).toEqual(['A', 'A']);
    expect(['B', 'J', 'A', 'C', 'P'].map(bodyZoneTouch)).toEqual(['B', 'B', 'B', 'B', 'B']);
    expect(['R', 'T'].map(bodyZoneTouch)).toEqual(['C', 'C']);
    expect(bodyZoneTouch('X')).toBeNull();
  });

  it('bodyZonesString garde les lettres valides, dans l’ordre, et plafonne', () => {
    expect(bodyZonesString(['B', 'x', 'J', 'A', 'Z'])).toBe('BJA');
    expect(bodyZonesString(Array(MAX_BODY_ZONES + 50).fill('T'))).toHaveLength(MAX_BODY_ZONES);
  });

  it('combats antérieurs : avant-bras, cuisse, pied restent comptés (ADR-0058)', () => {
    const c = emptyBodyZoneCounts();
    addBodyZones(c, 'ACPAH');
    expect(c).toMatchObject({ A: 2, C: 1, P: 1, H: 1 });
  });

  it('addBodyZones compte chaque zone', () => {
    const c = emptyBodyZoneCounts();
    addBodyZones(c, 'BJBM');
    addBodyZones(c, 'B');
    addBodyZones(c, undefined);
    addBodyZones(c, null);
    expect(c).toEqual({ B: 3, A: 0, M: 1, J: 1, C: 0, P: 0, T: 0, R: 0, H: 0 });
  });
});
