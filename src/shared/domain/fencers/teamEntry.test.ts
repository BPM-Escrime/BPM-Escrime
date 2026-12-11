/**
 * Tests : entrée en équipes (binômes) : catégorie, sexe, niveau (docs/adr/0043, F4c)
 */
import { describe, it, expect } from 'vitest';
import { Category, Gender } from '../../types';
import {
  DEFAULT_TEAM_LEVELS,
  levelFromText,
  levelLabel,
  levelRankOf,
  memberBirthYear,
  teamCategory,
  teamGender,
  teamMembersLabel,
} from './teamEntry';

// Saison 2026-2027 (refDate après le 1er septembre 2026)
const REF = new Date(2026, 10, 5);
const born = (...dates: Array<string | undefined>) => dates.map(birthDate => ({ birthDate }));

describe('catégorie d’équipe', () => {
  it('lit l’année de naissance depuis AAAA-MM-JJ', () => {
    expect(memberBirthYear({ birthDate: '1989-01-06' })).toBe(1989);
    expect(memberBirthYear({})).toBeUndefined();
  });

  it('moyenne des années de naissance, saison au 1er septembre', () => {
    // Âges atteints l'année de fin de saison (2027, table FFE, #2665)
    // (1989 + 1961) / 2 = 1975 → 52 ans → V2
    expect(teamCategory(born('1989-06-01', '1961-08-27'), REF)).toBe(Category.V2);
    // (2008 + 1980) / 2 = 1994 → 33 ans → SEN
    expect(teamCategory(born('2008-06-14', '1980-03-01'), REF)).toBe(Category.SENIOR);
    // Né en 1977 : 49 ans en 2026, fin de la saison 2025-2026 (V1) ; 50 ans en 2027 (V2)
    expect(teamCategory(born('1977-01-01', '1977-01-01'), new Date(2026, 7, 31))).toBe(Category.V1);
    expect(teamCategory(born('1977-01-01', '1977-01-01'), new Date(2026, 8, 1))).toBe(Category.V2);
  });

  it('âge moyen décimal arrondi au-dessus (39,5 ans → 40 → V1)', () => {
    // 1987 (40 ans) + 1988 (39 ans) → 39,5 ans → 40 → V1
    expect(teamCategory(born('1987-01-01', '1988-01-01'), REF)).toBe(Category.V1);
    // 1988,5 → 38,5 → 39 → SEN
    expect(teamCategory(born('1988-01-01', '1989-01-01'), REF)).toBe(Category.SENIOR);
    // 1977 (50 ans) + 1996 (31 ans) → 40,5 ans → 41 → V1
    expect(teamCategory(born('1977-12-31', '1996-01-01'), REF)).toBe(Category.V1);
  });

  it('catégories jeunes d’après l’âge de fin de saison', () => {
    expect(teamCategory(born('2016-01-01', '2016-06-01'), REF)).toBe(Category.U11);
    expect(teamCategory(born('2008-01-01', '2008-06-01'), REF)).toBe(Category.U20);
  });

  it('une seule date connue : elle sert ; aucune : undefined (catégorie saisie)', () => {
    expect(teamCategory(born('1980-03-01', undefined), REF)).toBe(Category.V1);
    expect(teamCategory(born(undefined, undefined), REF)).toBeUndefined();
    expect(teamCategory([], REF)).toBeUndefined();
  });

  it('la date de saison est injectée (pas d’horloge)', () => {
    const team = born('1978-06-01', '1978-06-01');
    expect(teamCategory(team, new Date(2026, 10, 5))).toBe(Category.V1); // 49 ans en 2027
    expect(teamCategory(team, new Date(2027, 10, 5))).toBe(Category.V2); // 50 ans en 2028
  });
});

describe('sexe d’équipe', () => {
  it('commun : celui des membres ; différent : mixte', () => {
    expect(teamGender([{ gender: 'M' }, { gender: 'M' }])).toBe(Gender.MALE);
    expect(teamGender([{ gender: 'F' }, { gender: 'F' }])).toBe(Gender.FEMALE);
    expect(teamGender([{ gender: 'F' }, { gender: 'M' }])).toBe(Gender.MIXED);
  });

  it('indéterminé (undefined) si un sexe manque', () => {
    expect(teamGender([{ gender: 'F' }, {}])).toBeUndefined();
    expect(teamGender([])).toBeUndefined();
  });
});

describe('niveau et libellés', () => {
  it('niveaux par défaut du plus faible au plus fort (liste des rapières), le plus grand est le plus fort', () => {
    expect(DEFAULT_TEAM_LEVELS).toEqual(['beginner', 'intermediate', 'expert']);
    expect(levelLabel(1, DEFAULT_TEAM_LEVELS)).toBe('beginner');
    expect(levelLabel(3, DEFAULT_TEAM_LEVELS)).toBe('expert');
    expect(levelLabel(4, DEFAULT_TEAM_LEVELS)).toBe('');
    expect(levelLabel(undefined, DEFAULT_TEAM_LEVELS)).toBe('');
  });

  it('codes par défaut traduits, libellé saisi tel quel', () => {
    const t = (c: string) => `T:${c}`;
    expect(levelLabel(3, DEFAULT_TEAM_LEVELS, t)).toBe('T:expert');
    expect(levelLabel(2, ['Loisir', 'Compétition'], t)).toBe('Compétition');
  });

  it('niveau lu d’un texte : rang, libellé saisi ou code traduit, sans casse ni accents', () => {
    const t = (c: string) => ({ beginner: 'Débutant', expert: 'Expert' })[c] ?? c;
    expect(levelFromText(' 2 ', ['Loisir', 'Compétition'])).toBe(2);
    expect(levelFromText('3', ['Loisir', 'Compétition'])).toBeUndefined();
    expect(levelFromText('competition', ['Loisir', 'Compétition'])).toBe(2);
    expect(levelFromText('DEBUTANT', DEFAULT_TEAM_LEVELS, t)).toBe(1);
    expect(levelFromText('expert', DEFAULT_TEAM_LEVELS)).toBe(3);
    expect(levelFromText('', DEFAULT_TEAM_LEVELS)).toBeUndefined();
    expect(levelFromText('Pro', DEFAULT_TEAM_LEVELS, t)).toBeUndefined();
  });

  it('rang de regroupement : du plus faible au plus fort, sans niveau en dernier', () => {
    const ranks = [{ level: 1 }, { level: 3 }, {}, { level: 2 }].map(levelRankOf);
    const order = [...ranks.keys()].sort((a, b) => ranks[a] - ranks[b]);
    expect(order).toEqual([0, 3, 1, 2]);
  });

  it('noms des membres en majuscules, séparés par « / »', () => {
    expect(teamMembersLabel([{ lastName: 'Dupont' }, { lastName: ' martin ' }])).toBe(
      'DUPONT / MARTIN'
    );
    expect(teamMembersLabel([{ lastName: 'Dupont' }, { lastName: '' }])).toBe('DUPONT');
  });
});
