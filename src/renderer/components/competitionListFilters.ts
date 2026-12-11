/**
 * BPM - Escrime - Filtres et tri de la liste des compétitions (#1534)
 * Licensed under GPL-3.0
 */

import type { Competition } from '../../shared/types';

export type FilterGroup = 'weapon' | 'gender' | 'category' | 'status';
export type CompetitionFilters = Record<FilterGroup, string[]>;
export type CompetitionSort = 'date_desc' | 'date_asc' | 'start_asc' | 'name_asc';

export const FILTER_GROUPS: FilterGroup[] = ['weapon', 'gender', 'category', 'status'];
export const SORT_OPTIONS: CompetitionSort[] = ['date_desc', 'date_asc', 'start_asc', 'name_asc'];
export const SORT_STORAGE_KEY = 'bellepoule-competition-sort';

export const emptyFilters = (): CompetitionFilters => ({
  weapon: [],
  gender: [],
  category: [],
  status: [],
});

export function hasActiveFilters(filters: CompetitionFilters): boolean {
  return FILTER_GROUPS.some(g => filters[g].length > 0);
}

/** Valeur d'une compétition pour un groupe de filtres */
export function filterValue(c: Competition, group: FilterGroup): string {
  return String(c[group] ?? '');
}

/** Valeurs distinctes présentes dans les données (les puces inutiles ne sont pas proposées) */
export function availableValues(competitions: Competition[], group: FilterGroup): string[] {
  return [...new Set(competitions.map(c => filterValue(c, group)).filter(Boolean))];
}

/** ET entre groupes, OU au sein d'un groupe */
export function applyFilters(
  competitions: Competition[],
  filters: CompetitionFilters
): Competition[] {
  if (!hasActiveFilters(filters)) return competitions;
  return competitions.filter(c =>
    FILTER_GROUPS.every(g => filters[g].length === 0 || filters[g].includes(filterValue(c, g)))
  );
}

const time = (c: Competition): number => new Date(c.date).getTime() || 0;

const HHMM = /^(\d{1,2}):(\d{2})$/;

/** Minutes depuis minuit d'une heure « HH:MM » ; null si absente ou illisible */
function minutesOf(value: string | undefined): number | null {
  const m = value ? HHMM.exec(value.trim()) : null;
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/**
 * Heure de début de l'épreuve (#2699), en minutes depuis minuit : début, sinon scratch, sinon
 * appel (horaires de l'épreuve, #1938) ; null sans horaire.
 */
export function startMinutes(c: Competition): number | null {
  const s = c.settings?.schedule;
  return minutesOf(s?.start) ?? minutesOf(s?.scratch) ?? minutesOf(s?.checkIn);
}

/** Jour local de l'épreuve (minuit, en ms), pour comparer les dates sans l'heure */
function dayOf(c: Competition): number {
  const d = new Date(c.date);
  return Number.isNaN(d.getTime())
    ? 0
    : new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

const byTitle = (a: Competition, b: Competition) =>
  a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });

/** Tri « Heure de début » : par jour, puis heure ; sans horaire après le même jour, puis par nom */
function compareStart(a: Competition, b: Competition): number {
  const day = dayOf(a) - dayOf(b);
  if (day !== 0) return day;
  const sa = startMinutes(a);
  const sb = startMinutes(b);
  if (sa !== sb) {
    if (sa === null) return 1;
    if (sb === null) return -1;
    return sa - sb;
  }
  return byTitle(a, b);
}

export function sortCompetitions(
  competitions: Competition[],
  sort: CompetitionSort
): Competition[] {
  const copy = [...competitions];
  if (sort === 'date_asc') return copy.sort((a, b) => time(a) - time(b));
  if (sort === 'start_asc') return copy.sort(compareStart);
  if (sort === 'name_asc') return copy.sort(byTitle);
  return copy.sort((a, b) => time(b) - time(a));
}

export function readSort(): CompetitionSort {
  try {
    const v = localStorage.getItem(SORT_STORAGE_KEY);
    return SORT_OPTIONS.includes(v as CompetitionSort) ? (v as CompetitionSort) : 'date_desc';
  } catch {
    return 'date_desc';
  }
}

export function writeSort(sort: CompetitionSort): void {
  try {
    localStorage.setItem(SORT_STORAGE_KEY, sort);
  } catch {
    /* stockage indisponible : la préférence n'est pas mémorisée */
  }
}
