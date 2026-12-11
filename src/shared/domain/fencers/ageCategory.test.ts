/**
 * Tests : catégorie d'âge d'après l'année de naissance, table FFE des catégories
 * (RS 2025-2026 § 2), âge atteint l'année de fin de saison (#2665)
 * Licensed under GPL-3.0
 */
import { describe, expect, it } from 'vitest';
import { ageCategoryFromBirthYear } from './ageCategory';

// Saison 2026-2027 : date d'épreuve en septembre (début) et en janvier (fin de saison)
const SEPT_2026 = new Date(2026, 8, 1);
const JAN_2027 = new Date(2027, 0, 15);

describe('catégorie d’âge : table FFE 2026-2027 (#2665)', () => {
  it.each([
    [1957, 'V4'],
    [1958, 'V3'],
    [1967, 'V3'],
    [1968, 'V2'],
    [1977, 'V2'],
    [1978, 'V1'],
    [1987, 'V1'],
    // +35 (1988 à 1992) : catégorie d'épreuve seulement (ADR-0050), le tireur reste senior
    [1988, 'SEN'],
    [1992, 'SEN'],
    [2006, 'SEN'],
    [2007, 'U20'],
    [2009, 'U20'],
    [2010, 'U17'],
    [2011, 'U17'],
    [2012, 'U15'],
  ] as const)('né en %i → %s', (year, category) => {
    expect(ageCategoryFromBirthYear(year, SEPT_2026)).toBe(category);
    expect(ageCategoryFromBirthYear(year, JAN_2027)).toBe(category);
  });

  it('septembre et janvier : même saison, même année de fin', () => {
    expect(ageCategoryFromBirthYear(1987, new Date(2026, 8, 1))).toBe('V1');
    expect(ageCategoryFromBirthYear(1987, new Date(2027, 7, 31))).toBe('V1');
  });

  it('avant le 1er septembre : saison précédente (2025-2026, fin 2026)', () => {
    // Table 2025-2026 : V1 1977 à 1986, V2 1967 à 1976, V3 1957 à 1966, V4 1956 et avant
    const aug2026 = new Date(2026, 7, 31);
    expect(ageCategoryFromBirthYear(1987, aug2026)).toBe('SEN');
    expect(ageCategoryFromBirthYear(1986, aug2026)).toBe('V1');
    expect(ageCategoryFromBirthYear(1977, aug2026)).toBe('V1');
    expect(ageCategoryFromBirthYear(1976, aug2026)).toBe('V2');
    expect(ageCategoryFromBirthYear(1967, aug2026)).toBe('V2');
    expect(ageCategoryFromBirthYear(1966, aug2026)).toBe('V3');
    expect(ageCategoryFromBirthYear(1957, aug2026)).toBe('V3');
    expect(ageCategoryFromBirthYear(1956, aug2026)).toBe('V4');
    expect(ageCategoryFromBirthYear(2006, aug2026)).toBe('U20');
    expect(ageCategoryFromBirthYear(2005, aug2026)).toBe('SEN');
  });
});
