/**
 * Mode Club : libellé des armes d'une séance (ADR-0086).
 */
import { describe, it, expect } from 'vitest';
import { Weapon } from '../../../shared/types';
import { sessionWeaponsLabel } from './ClubWeaponSelect';

const t = (key: string): string => key;

describe('sessionWeaponsLabel (docs/adr/0086)', () => {
  it('liste entière jointe par « + »', () => {
    const label = sessionWeaponsLabel(
      { weapon: Weapon.FOIL, weapons: [Weapon.FOIL, Weapon.EPEE] },
      t
    );
    expect(label.split(' + ')).toHaveLength(2);
  });

  it('séance sans liste : repli sur l’arme seule', () => {
    const label = sessionWeaponsLabel({ weapon: Weapon.SABRE, weapons: [] }, t);
    expect(label).not.toBe('');
    expect(label).not.toContain('+');
  });

  it('séance sans arme : libellé vide', () => {
    expect(sessionWeaponsLabel({ weapon: undefined, weapons: [] }, t)).toBe('');
  });
});
