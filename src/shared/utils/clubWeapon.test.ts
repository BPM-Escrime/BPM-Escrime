/**
 * BPM - Escrime - Armes d'une séance du Mode Club (ADR-0086)
 * Licensed under GPL-3.0
 */
import { describe, expect, it } from 'vitest';
import {
  normalizeSessionWeapons,
  primarySessionWeapon,
  sessionCoversWeapon,
  type ClubWeaponCode,
} from './clubWeapon';

describe('normalizeSessionWeapons', () => {
  it('ordre canonique, sans doublon ni code inconnu', () => {
    expect(normalizeSessionWeapons(['s', 'A', 'F', 'S', 'Z', 3])).toEqual(['F', 'S', 'A']);
  });

  it('accepte une chaîne « F,E » et refuse le reste', () => {
    expect(normalizeSessionWeapons('E, F')).toEqual(['F', 'E']);
    expect(normalizeSessionWeapons(undefined)).toEqual([]);
    expect(normalizeSessionWeapons(42)).toEqual([]);
  });
});

describe('primarySessionWeapon', () => {
  it('1re arme de compétition, sinon « A », sinon rien', () => {
    expect(primarySessionWeapon(['A', 'S'] as ClubWeaponCode[])).toBe('S');
    expect(primarySessionWeapon(['A'] as ClubWeaponCode[])).toBe('A');
    expect(primarySessionWeapon([])).toBeUndefined();
  });
});

describe('sessionCoversWeapon', () => {
  it('séance sans arme ou sans filtre : toujours retenue', () => {
    expect(sessionCoversWeapon([], 'E')).toBe(true);
    expect(sessionCoversWeapon(['F'] as ClubWeaponCode[], undefined)).toBe(true);
  });

  it('séance multi-armes : retenue si elle contient l’arme', () => {
    const w = ['F', 'E'] as ClubWeaponCode[];
    expect(sessionCoversWeapon(w, 'E')).toBe(true);
    expect(sessionCoversWeapon(w, 'S')).toBe(false);
  });
});
