import { describe, expect, it } from 'vitest';
import {
  MAX_BODY_ZONES,
  addBodyZones,
  bodyZoneList,
  bodyZonesString,
  emptyBodyZoneCounts,
  isBodyZoneCode,
} from './bodyZones';

describe('zones du corps (docs/adr/0055)', () => {
  it('alphabet fermé : seules les huit lettres sont reconnues', () => {
    for (const z of ['B', 'A', 'M', 'J', 'C', 'P', 'T', 'R']) expect(isBodyZoneCode(z)).toBe(true);
    for (const z of ['a', 'Z', 'X', '', 1, null]) expect(isBodyZoneCode(z)).toBe(false);
  });

  it('bodyZonesString garde les lettres valides, dans l’ordre, et plafonne', () => {
    expect(bodyZonesString(['B', 'x', 'J', 'A', 'Z'])).toBe('BJA');
    expect(bodyZonesString(Array(MAX_BODY_ZONES + 50).fill('T'))).toHaveLength(MAX_BODY_ZONES);
  });

  it('bodyZoneList filtre une valeur de tablette quelconque, dans l’ordre, et plafonne', () => {
    expect(bodyZoneList(['B', 'x', 'J', 3, null, 'R'])).toEqual(['B', 'J', 'R']);
    expect(bodyZoneList(Array(MAX_BODY_ZONES + 1).fill('P'))).toHaveLength(MAX_BODY_ZONES);
    expect(bodyZoneList('BJ')).toEqual([]);
    expect(bodyZoneList(undefined)).toEqual([]);
  });

  it('addBodyZones compte chaque zone sans lien avec un barème de points', () => {
    const c = emptyBodyZoneCounts();
    addBodyZones(c, 'BJBM');
    addBodyZones(c, 'B');
    addBodyZones(c, undefined);
    addBodyZones(c, null);
    expect(c).toEqual({ B: 3, A: 0, M: 1, J: 1, C: 0, P: 0, T: 0, R: 0 });
  });
});
