/**
 * Tests : âge et catégorie des équipes du tournoi des rapières (#1441)
 * Licensed under GPL-3.0
 */
import { describe, it, expect } from 'vitest';
import {
  rapieresBirthYear,
  rapieresCategoryAbbr,
  rapieresCategoryFromBirthYear,
  rapieresTeamCategory,
  rapieresTeamGender,
} from './rapieresAge';
import type { RapieresTeamInfo } from './rapieres.types';

// Saison 2026-2027 (refDate après le 1er septembre 2026)
const REF = new Date(2026, 10, 5);

const team = (
  a: Partial<RapieresTeamInfo['fencers'][0]>,
  b: Partial<RapieresTeamInfo['fencers'][0]>
): RapieresTeamInfo => ({
  level: 'beginner',
  fencers: [
    { firstName: 'A', lastName: 'a', category: 'SENIOR', ...a },
    { firstName: 'B', lastName: 'b', category: 'SENIOR', ...b },
  ],
});

describe('rapieresAge', () => {
  it('lit l’année de naissance depuis AAAA-MM-JJ', () => {
    expect(rapieresBirthYear({ birthDate: '1989-01-06' })).toBe(1989);
    expect(rapieresBirthYear({})).toBeUndefined();
  });

  it('applique les tranches d’âge de la saison (âge atteint en 2027, fin de saison, #2665)', () => {
    expect(rapieresCategoryFromBirthYear(2008, REF)).toBe('M20'); // 19 ans
    expect(rapieresCategoryFromBirthYear(1993, REF)).toBe('SENIOR'); // 34 ans
    expect(rapieresCategoryFromBirthYear(1980, REF)).toBe('V1'); // 47 ans
    expect(rapieresCategoryFromBirthYear(1965, REF)).toBe('V3'); // 62 ans
  });

  it('catégorie d’équipe = moyenne des années de naissance des deux tireurs', () => {
    // (1989 + 1961) / 2 = 1975 → 52 ans → V2
    const t = team({ birthDate: '1989-06-01' }, { birthDate: '1961-08-27' });
    expect(rapieresTeamCategory(t, REF)).toBe('V2');
    // (2008 + 1980) / 2 = 1994 → 33 ans → SENIOR
    expect(
      rapieresTeamCategory(team({ birthDate: '2008-06-14' }, { birthDate: '1980-03-01' }), REF)
    ).toBe('SENIOR');
  });

  it('âge moyen décimal arrondi au-dessus (#1864)', () => {
    // 1977 (50 ans) + 1996 (31 ans) → 40,5 ans → 41 → V1
    expect(
      rapieresTeamCategory(team({ birthDate: '1977-12-31' }, { birthDate: '1996-01-01' }), REF)
    ).toBe('V1');
    // 1987,5 → 39,5 ans → 40 → V1 ; 1988,5 → 38,5 → 39 → SENIOR
    expect(rapieresCategoryFromBirthYear(1987.5, REF)).toBe('V1');
    expect(rapieresCategoryFromBirthYear(1988.5, REF)).toBe('SENIOR');
    // M20 → SENIOR : 2006,5 → 20,5 → 21 ; 2007,5 → 19,5 → 20 → M20
    expect(rapieresCategoryFromBirthYear(2006.5, REF)).toBe('SENIOR');
    expect(rapieresCategoryFromBirthYear(2007.5, REF)).toBe('M20');
  });

  it('année de naissance seule compte, pas la date (#1864)', () => {
    // né le 1er janvier ou le 31 décembre 1987 : même catégorie (V1 en 2026-2027)
    expect(rapieresTeamCategory(team({ birthDate: '1987-01-01' }, {}), REF)).toBe('V1');
    expect(rapieresTeamCategory(team({ birthDate: '1987-12-31' }, {}), REF)).toBe('V1');
  });

  it('une seule date connue : elle sert ; aucune : catégorie saisie', () => {
    expect(rapieresTeamCategory(team({ birthDate: '1980-03-01' }, {}), REF)).toBe('V1');
    expect(rapieresTeamCategory(team({ category: 'V3' }, { category: 'M20' }), REF)).toBe('V3');
  });

  it('sexe d’équipe : M, F, mixte ; indéterminé si un sexe manque', () => {
    expect(rapieresTeamGender(team({ gender: 'M' }, { gender: 'M' }))).toBe('M');
    expect(rapieresTeamGender(team({ gender: 'F' }, { gender: 'F' }))).toBe('F');
    expect(rapieresTeamGender(team({ gender: 'F' }, { gender: 'M' }))).toBe('MIXED');
    expect(rapieresTeamGender(team({ gender: 'F' }, {}))).toBeUndefined();
  });

  it('abréviation de catégorie pour la colonne « Cat. » des poules (#1864)', () => {
    expect(rapieresCategoryAbbr('SENIOR')).toBe('Sen');
    expect(rapieresCategoryAbbr('V1')).toBe('V1');
    expect(rapieresCategoryAbbr('M20')).toBe('M20');
    expect(rapieresCategoryAbbr('HANDI')).toBe('Hand');
  });
});
