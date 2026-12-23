// @vitest-environment jsdom
import React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BodyZoneFigure, bodyZoneFill, mostTouchedZone, shownBodyZones } from './BodyZoneFigure';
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

  it('zones montrées : saisies toujours, retirées (avant-bras, cuisse, pied) si touchées', () => {
    expect(shownBodyZones(emptyBodyZoneCounts())).toEqual(['B', 'M', 'J', 'T', 'R', 'H']);
    expect(shownBodyZones({ ...emptyBodyZoneCounts(), C: 1 })).toContain('C');
  });

  it('arme olympique : manche du sabre montrée seulement si touchée (#2522)', () => {
    expect(shownBodyZones(emptyBodyZoneCounts(), true)).toEqual(['B', 'M', 'J', 'T', 'R']);
    expect(shownBodyZones({ ...emptyBodyZoneCounts(), H: 1 }, true)).toContain('H');
    const { container } = render(<BodyZoneFigure counts={emptyBodyZoneCounts()} olympic />);
    expect(container.querySelector('svg')!.getAttribute('aria-label')).not.toContain('H=');
    expect(container.querySelectorAll('.zone-legend')).toHaveLength(5);
  });

  it('rendu : zones retirées jamais touchées absentes de la légende et de l’aria-label', () => {
    const { container } = render(
      <BodyZoneFigure counts={{ ...emptyBodyZoneCounts(), B: 2, C: 1 }} />
    );
    const aria = container.querySelector('svg')!.getAttribute('aria-label')!;
    expect(aria).toContain('C=1');
    expect(aria).not.toContain('A=');
    expect(aria).not.toContain('P=');
    expect(container.querySelectorAll('.zone-legend')).toHaveLength(7);
  });
});
