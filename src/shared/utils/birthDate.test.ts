import { afterEach, describe, it, expect } from 'vitest';
import { Category } from '../types';
import { categoryFromBirthDate, computeMissingCategories } from '../domain/fencers/fencerCategory';
import { birthYearOf, localDayDate, localToday } from './birthDate';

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

describe('localDayDate : catégorie sans décalage de fuseau (docs/adr/0039)', () => {
  const initialTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = initialTz;
  });

  it.each(['America/New_York', 'Europe/Paris', 'Pacific/Auckland', 'UTC'])(
    '%s : né un 1er janvier, épreuve un 1er septembre (minuit UTC en base)',
    tz => {
      process.env.TZ = tz;
      expect(localDayDate('2010-01-01T00:00:00.000Z')?.getFullYear()).toBe(2010);
      expect(localDayDate(new Date(2010, 0, 1))?.getDate()).toBe(1);
      expect(localDayDate(undefined)).toBeUndefined();
      // Saison 2026-2027 : M17 = nés en 2010 ou 2011, M20 = 2007 à 2009
      const dec2026 = localDayDate('2026-12-06T00:00:00.000Z')!;
      const r = computeMissingCategories(
        [
          { id: 'jan', birthDate: localDayDate('2010-01-01T00:00:00.000Z'), category: undefined },
          { id: 'may', birthDate: localDayDate('2009-05-02T00:00:00.000Z'), category: undefined },
        ],
        dec2026
      );
      expect(r.updates).toEqual([
        { fencerId: 'jan', category: Category.U17 },
        { fencerId: 'may', category: Category.U20 },
      ]);
      // 1er septembre 2026 en base : déjà la saison 2026-2027, pas le 31 août
      const born = localDayDate('2009-05-02T00:00:00.000Z');
      expect(categoryFromBirthDate(born, localDayDate('2026-09-01T00:00:00.000Z')!)).toBe(
        Category.U20
      );
      expect(categoryFromBirthDate(born, localDayDate('2026-08-31T00:00:00.000Z')!)).toBe(
        Category.U17
      );
    }
  );
});

describe('localToday : jour local, jamais le jour UTC', () => {
  const initialTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = initialTz;
  });

  it('Paris, 1er septembre à 00:30 (31 août 22:30 UTC) : 1er septembre', () => {
    process.env.TZ = 'Europe/Paris';
    expect(localToday(new Date('2026-08-31T22:30:00.000Z'))).toBe('2026-09-01');
  });

  it('New York, 31 août à 23:30 (1er septembre 03:30 UTC) : 31 août', () => {
    process.env.TZ = 'America/New_York';
    expect(localToday(new Date('2026-09-01T03:30:00.000Z'))).toBe('2026-08-31');
  });

  it('sans argument : maintenant, format AAAA-MM-JJ', () => {
    expect(localToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
