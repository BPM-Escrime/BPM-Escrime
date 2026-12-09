import { describe, it, expect } from 'vitest';
import { epreuveTagOf } from './epreuveTag';

describe('epreuveTagOf', () => {
  it('catégorie jeune et sexe : M11 F, M13 H', () => {
    expect(epreuveTagOf('U11', 'F')).toBe('M11 F');
    expect(epreuveTagOf('U13', 'M')).toBe('M13 H');
  });

  it('seniors mixtes : Senior M', () => {
    expect(epreuveTagOf('SEN', 'X')).toBe('Senior M');
    expect(epreuveTagOf('SENIOR', 'X')).toBe('Senior M');
  });

  it('vétérans et +35', () => {
    expect(epreuveTagOf('V1', 'F')).toBe('V1 F');
    expect(epreuveTagOf('V35', 'F')).toBe('+35 F');
  });

  it('élément absent omis', () => {
    expect(epreuveTagOf('U9', undefined)).toBe('M9');
    expect(epreuveTagOf(undefined, 'F')).toBe('F');
    expect(epreuveTagOf(null, null)).toBe('');
  });
});
