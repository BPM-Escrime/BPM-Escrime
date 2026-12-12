// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  applyFilters,
  availableValues,
  emptyFilters,
  readSort,
  sortCompetitions,
  startMinutes,
  writeSort,
} from './competitionListFilters';
import type { Competition } from '../../shared/types';

const c = (title: string, date: string, extra: Record<string, unknown> = {}) =>
  ({
    id: title,
    title,
    date,
    weapon: 'E',
    gender: 'M',
    category: 'SEN',
    status: 'draft',
    ...extra,
  }) as unknown as Competition;

const list = [
  c('Bravo', '2026-02-01'),
  c('Alpha', '2026-03-01', { weapon: 'F', status: 'completed' }),
  c('Charlie', '2026-01-01', { gender: 'F', category: 'U15' }),
];

describe('competitionListFilters', () => {
  beforeEach(() => localStorage.clear());

  it('filtre en ET entre groupes et OU dans un groupe', () => {
    expect(applyFilters(list, emptyFilters())).toBe(list);
    expect(applyFilters(list, { ...emptyFilters(), weapon: ['F'] }).map(x => x.title)).toEqual([
      'Alpha',
    ]);
    expect(applyFilters(list, { ...emptyFilters(), weapon: ['E', 'F'] })).toHaveLength(3);
    expect(applyFilters(list, { ...emptyFilters(), weapon: ['E'], gender: ['F'] })).toHaveLength(1);
    expect(applyFilters(list, { ...emptyFilters(), status: ['in_progress'] })).toHaveLength(0);
  });

  it('liste les valeurs présentes', () => {
    expect(availableValues(list, 'weapon').sort()).toEqual(['E', 'F']);
  });

  it('trie par date et par nom sans muter la liste', () => {
    expect(sortCompetitions(list, 'date_desc').map(x => x.title)).toEqual([
      'Alpha',
      'Bravo',
      'Charlie',
    ]);
    expect(sortCompetitions(list, 'date_asc').map(x => x.title)).toEqual([
      'Charlie',
      'Bravo',
      'Alpha',
    ]);
    expect(sortCompetitions(list, 'name_asc').map(x => x.title)).toEqual([
      'Alpha',
      'Bravo',
      'Charlie',
    ]);
    expect(list[0].title).toBe('Bravo');
  });

  it('mémorise le tri', () => {
    expect(readSort()).toBe('date_desc');
    writeSort('name_asc');
    expect(readSort()).toBe('name_asc');
    localStorage.setItem('bellepoule-competition-sort', 'bogus');
    expect(readSort()).toBe('date_desc');
  });
});

describe('tri « Heure de début » (#2699)', () => {
  const at = (title: string, date: string, schedule?: Record<string, string>) =>
    c(title, date, schedule ? { settings: { schedule } } : {});

  it('trie par jour, puis heure (début, sinon scratch, sinon appel), sans horaire ensuite', () => {
    const sorted = sortCompetitions(
      [
        at('Sans horaire', '2026-03-01'),
        at('Lendemain', '2026-03-02', { start: '08:00' }),
        at('Scratch 9:15', '2026-03-01', { scratch: '09:15' }),
        at('Début 13:30', '2026-03-01', { start: '13:30', checkIn: '08:00' }),
        at('Appel 8:30', '2026-03-01', { checkIn: '8:30' }),
        at('Veille', '2026-02-28'),
      ],
      'start_asc'
    );
    expect(sorted.map(x => x.title)).toEqual([
      'Veille',
      'Appel 8:30',
      'Scratch 9:15',
      'Début 13:30',
      'Sans horaire',
      'Lendemain',
    ]);
  });

  it('heure illisible = sans horaire ; égalité départagée par le nom', () => {
    expect(startMinutes(at('x', '2026-03-01', { start: '25:00' }))).toBeNull();
    expect(startMinutes(at('x', '2026-03-01', { start: '9:05' }))).toBe(545);
    const sorted = sortCompetitions(
      [
        at('Bravo', '2026-03-01', { start: '09:00' }),
        at('alpha', '2026-03-01', { start: '09:00' }),
      ],
      'start_asc'
    );
    expect(sorted.map(x => x.title)).toEqual(['alpha', 'Bravo']);
  });

  it('mémorise le tri « Heure de début »', () => {
    writeSort('start_asc');
    expect(readSort()).toBe('start_asc');
  });
});
