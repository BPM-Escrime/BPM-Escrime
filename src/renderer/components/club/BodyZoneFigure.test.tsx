import { describe, expect, it } from 'vitest';
import { bodyZoneFill, mostTouchedZone } from './BodyZoneFigure';
import { emptyBodyZoneCounts } from '../../../shared/domain/club/bodyZones';

describe('mannequin des zones du corps (docs/adr/0055)', () => {
  it('zone la plus touchée : premier maximum, null sans touche', () => {
    expect(mostTouchedZone(emptyBodyZoneCounts())).toBeNull();
    expect(mostTouchedZone({ ...emptyBodyZoneCounts(), J: 3, B: 3, R: 1 })).toBe('B');
    expect(mostTouchedZone({ ...emptyBodyZoneCounts(), T: 2 })).toBe('T');
  });

  it('intensité : gris sans touche, teinte rouge (portées) ou bleue (reçues) selon le total', () => {
    expect(bodyZoneFill(0, 5, 'given')).toBe('#e5e7eb');
    expect(bodyZoneFill(5, 5, 'given')).toBe('rgba(220,38,38,1.00)');
    expect(bodyZoneFill(1, 5, 'received')).toMatch(/^rgba\(37,99,235,/);
  });
});
