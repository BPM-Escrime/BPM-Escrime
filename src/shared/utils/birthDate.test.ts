import { describe, it, expect } from 'vitest';
import { birthYearOf } from './birthDate';

describe('birthYearOf', () => {
  it('né un 1er janvier : même année en minuit UTC (base) et en minuit local (saisie)', () => {
    expect(birthYearOf(new Date('2001-01-01T00:00:00.000Z'))).toBe('2001');
    expect(birthYearOf('2001-01-01T00:00:00.000Z')).toBe('2001');
    expect(birthYearOf(new Date(2001, 0, 1))).toBe('2001');
    expect(birthYearOf('2001-01-01')).toBe('2001');
  });

  it('né un 31 décembre : pas d’année suivante à l’est de Greenwich', () => {
    expect(birthYearOf(new Date('2000-12-31T00:00:00.000Z'))).toBe('2000');
    expect(birthYearOf(new Date(2000, 11, 31))).toBe('2000');
  });

  it('absente ou invalide → null', () => {
    expect(birthYearOf(undefined)).toBeNull();
    expect(birthYearOf('pas une date')).toBeNull();
  });
});
