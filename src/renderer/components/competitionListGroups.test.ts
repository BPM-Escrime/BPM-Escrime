// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  canGroupByDay,
  groupByDay,
  readGroupByDay,
  writeGroupByDay,
} from './competitionListGroups';
import type { Competition } from '../../shared/types';

const c = (id: string) => ({ id, title: id }) as unknown as Competition;
const day = (id: string, date: string, competitionIds: string[]) => ({
  id,
  name: `Journée ${id}`,
  date,
  competitionIds,
});

const days = [
  day('sam', '2026-03-14', ['a', 'b']),
  day('dim', '2026-03-15', ['c']),
  day('vide', '2026-03-20', ['zz']),
];

describe('competitionListGroups (#2699)', () => {
  beforeEach(() => localStorage.clear());

  it('regroupe possible dès qu’une journée contient une épreuve affichée', () => {
    expect(canGroupByDay([c('x')], days)).toBe(false);
    expect(canGroupByDay([c('x'), c('c')], days)).toBe(true);
    expect(canGroupByDay([c('a')], [])).toBe(false);
  });

  it('groupes par date décroissante, ordre du tri gardé, « Hors journée » en dernier', () => {
    const groups = groupByDay([c('b'), c('x'), c('c'), c('a')], days, 'date_desc');
    expect(groups.map(g => g.day?.id ?? null)).toEqual(['dim', 'sam', null]);
    expect(groups[1].competitions.map(x => x.id)).toEqual(['b', 'a']);
    expect(groups[2].competitions.map(x => x.id)).toEqual(['x']);
  });

  it('dates croissantes pour les tris « anciennes d’abord » et « heure de début »', () => {
    for (const sort of ['date_asc', 'start_asc'] as const) {
      expect(groupByDay([c('a'), c('c')], days, sort).map(g => g.day?.id)).toEqual(['sam', 'dim']);
    }
  });

  it('pas de groupe vide, ni « Hors journée » sans épreuve', () => {
    const groups = groupByDay([c('a')], days, 'name_asc');
    expect(groups.map(g => g.day?.id)).toEqual(['sam']);
  });

  it('mémorise la préférence (désactivée par défaut)', () => {
    expect(readGroupByDay()).toBe(false);
    writeGroupByDay(true);
    expect(readGroupByDay()).toBe(true);
  });
});
