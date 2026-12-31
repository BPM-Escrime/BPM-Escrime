/**
 * BPM - Escrime - Regroupement des compétitions de l'accueil par journée (#2699)
 * Une épreuve est listée sous une journée au plus (sa première, docs/adr/0119) (competitions.event_day_id). Les groupes
 * reprennent l'ordre du tri choisi à l'intérieur ; « Hors journée » en dernier.
 * Licensed under GPL-3.0
 */
import type { Competition } from '../../shared/types';
import type { EventDay } from '../../shared/types/eventDay';
import type { CompetitionSort } from './competitionListFilters';

export const GROUP_STORAGE_KEY = 'bellepoule-competition-group-by-day';

export interface CompetitionGroup {
  /** null : épreuves hors journée */
  day: Pick<EventDay, 'id' | 'name' | 'date'> | null;
  competitions: Competition[];
}

type DayRef = Pick<EventDay, 'id' | 'name' | 'date' | 'competitionIds' | 'continuedIds'>;

/** Au moins une journée contient une des épreuves affichées */
export function canGroupByDay(competitions: Competition[], days: DayRef[]): boolean {
  const ids = new Set(competitions.map(c => c.id));
  return days.some(d => d.competitionIds.some(id => ids.has(id)));
}

/**
 * Groupes par journée, dans l'ordre des dates (croissant pour les tris « anciennes d'abord » et
 * « heure de début », décroissant sinon), puis « Hors journée ». `competitions` est déjà trié :
 * l'ordre est gardé dans chaque groupe. Journées sans épreuve affichée : absentes.
 */
export function groupByDay(
  competitions: Competition[],
  days: DayRef[],
  sort: CompetitionSort
): CompetitionGroup[] {
  const dayOf = new Map<string, DayRef>();
  // Épreuve répartie (docs/adr/0119) : rangée sous sa première journée
  for (const d of days)
    for (const id of d.competitionIds) if (!d.continuedIds?.includes(id)) dayOf.set(id, d);
  const byDay = new Map<string, Competition[]>();
  const outside: Competition[] = [];
  for (const c of competitions) {
    const d = dayOf.get(c.id);
    if (!d) {
      outside.push(c);
      continue;
    }
    const list = byDay.get(d.id);
    if (list) list.push(c);
    else byDay.set(d.id, [c]);
  }
  const ascending = sort === 'date_asc' || sort === 'start_asc';
  const groups: CompetitionGroup[] = days
    .filter(d => byDay.has(d.id))
    .sort((a, b) => {
      const cmp = a.date.localeCompare(b.date) || a.name.localeCompare(b.name);
      return ascending ? cmp : -cmp;
    })
    .map(d => ({
      day: { id: d.id, name: d.name, date: d.date },
      competitions: byDay.get(d.id) ?? [],
    }));
  if (outside.length > 0) groups.push({ day: null, competitions: outside });
  return groups;
}

export function readGroupByDay(): boolean {
  try {
    return localStorage.getItem(GROUP_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeGroupByDay(on: boolean): void {
  try {
    localStorage.setItem(GROUP_STORAGE_KEY, on ? '1' : '0');
  } catch {
    /* stockage indisponible : la préférence n'est pas mémorisée */
  }
}
