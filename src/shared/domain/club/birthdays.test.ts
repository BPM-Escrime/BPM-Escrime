/**
 * BPM - Escrime - Mode Club (#2681) : fenêtre des anniversaires proches.
 * Licensed under GPL-3.0
 */
import { describe, expect, it } from 'vitest';
import {
  birthdayOffsetDays,
  birthdayTurningAge,
  isBirthdaySoon,
  membersWithBirthdaySoon,
} from './birthdays';

describe('birthdayOffsetDays', () => {
  it('0 le jour même, ± jours autour', () => {
    expect(birthdayOffsetDays('1990-06-15', '2026-06-15')).toBe(0);
    expect(birthdayOffsetDays('1990-06-12', '2026-06-15')).toBe(-3);
    expect(birthdayOffsetDays('1990-06-18', '2026-06-15')).toBe(3);
  });

  it('gère le passage d’année (31 déc. / 1er janv.)', () => {
    expect(birthdayOffsetDays('1990-01-02', '2026-12-31')).toBe(2);
    expect(birthdayOffsetDays('1990-12-30', '2027-01-01')).toBe(-2);
  });

  it('null sans date complète ou invalide', () => {
    expect(birthdayOffsetDays(undefined, '2026-06-15')).toBeNull();
    expect(birthdayOffsetDays('', '2026-06-15')).toBeNull();
    expect(birthdayOffsetDays('1990', '2026-06-15')).toBeNull();
    expect(birthdayOffsetDays('1990-06-15', 'pas-une-date')).toBeNull();
  });
});

describe('isBirthdaySoon', () => {
  it('J-3, J, J+3 inclus ; J-4 et J+4 exclus', () => {
    const today = '2026-06-15';
    expect(isBirthdaySoon('2000-06-12', today)).toBe(true);
    expect(isBirthdaySoon('2000-06-15', today)).toBe(true);
    expect(isBirthdaySoon('2000-06-18', today)).toBe(true);
    expect(isBirthdaySoon('2000-06-11', today)).toBe(false);
    expect(isBirthdaySoon('2000-06-19', today)).toBe(false);
  });

  it('fenêtre à cheval sur le 1er janvier', () => {
    expect(isBirthdaySoon('1980-01-02', '2026-12-30')).toBe(true);
    expect(isBirthdaySoon('1980-12-29', '2027-01-01')).toBe(true);
    expect(isBirthdaySoon('1980-12-27', '2027-01-01')).toBe(false);
    expect(isBirthdaySoon('1980-12-27', '2026-12-20')).toBe(false);
  });
});

describe('membersWithBirthdaySoon', () => {
  it('filtre les actifs, trie du plus proche au plus lointain', () => {
    const today = '2026-06-15';
    const list = [
      { firstName: 'Léa', lastName: 'Martin', birthDate: '2000-06-18', active: true },
      { firstName: 'Paul', lastName: 'Durand', birthDate: '2000-06-15', active: true },
      { firstName: 'Ana', lastName: 'Bey', birthDate: '2000-06-12', active: false },
      { firstName: 'Zoé', lastName: 'Roux', birthDate: '2000-07-01', active: true },
      { firstName: 'Max', lastName: 'Lenoir', birthYear: 2000, active: true },
    ];
    expect(membersWithBirthdaySoon(list, today).map(m => m.firstName)).toEqual(['Paul', 'Léa']);
  });
});

describe('birthdayTurningAge', () => {
  it('âge atteint à l’occurrence la plus proche', () => {
    expect(birthdayTurningAge('2000-12-11', '2026-12-11')).toBe(26);
    expect(birthdayTurningAge('2000-12-14', '2026-12-11')).toBe(26);
    expect(birthdayTurningAge('2000-12-08', '2026-12-11')).toBe(26);
  });

  it('passage d’année : 31 déc. / 2 janv.', () => {
    expect(birthdayTurningAge('1990-01-02', '2026-12-31')).toBe(37);
    expect(birthdayTurningAge('1990-12-30', '2027-01-01')).toBe(36);
  });

  it('null sans date complète', () => {
    expect(birthdayTurningAge(undefined, '2026-06-15')).toBeNull();
    expect(birthdayTurningAge('1990', '2026-06-15')).toBeNull();
  });
});
