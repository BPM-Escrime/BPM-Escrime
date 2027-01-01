/**
 * Ordre de passage (docs/adr/0127 § 5) : règles pures et rejeu.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  ARTISTIC_EVENT as E,
  PERFORMANCE_STATUSES,
  applyRunningOrder,
  drawRunningOrder,
  isValidRunningOrder,
  plannedIdsOf,
  projectArtistic,
  publicViewOf,
  type PerformanceStatus,
} from './index';

const perf = (performanceId: string, order: number, status: PerformanceStatus = 'planned') => ({
  performanceId,
  order,
  status,
});
const view = (list: readonly { performanceId: string; order: number }[]) =>
  list.map(p => `${p.order}${p.performanceId}`);
const perfs = [perf('a', 1), perf('b', 2, 'called'), perf('c', 3), perf('d', 7)];

describe('liste', () => {
  it('nomme chaque prestation prévue, une fois et elle seule', () => {
    expect(isValidRunningOrder(['d', 'a', 'c'], perfs)).toBe(true);
    for (const ids of [[], ['a', 'c'], ['a', 'c', 'd', 'b'], ['a', 'c', 'c'], ['a', 'c', 'x']])
      expect(isValidRunningOrder(ids, perfs)).toBe(false);
    expect(isValidRunningOrder(['a', 'c', 'd', 'a'], perfs)).toBe(false);
  });
  it('seul l’état `planned` change de place', () => {
    const all = PERFORMANCE_STATUSES.map((s, i) => perf(s, i + 1, s));
    expect(plannedIdsOf(all)).toEqual(['planned']);
  });
  it('aucune prestation prévue : rien à ordonner, refusée', () => {
    expect(isValidRunningOrder([], [perf('b', 1, 'called')])).toBe(false);
  });
});

describe('numéros', () => {
  it('partagés dans l’ordre de la liste ; une prestation appelée garde le sien', () => {
    expect(view(applyRunningOrder(perfs, ['d', 'a', 'c']))).toEqual(['1d', '2b', '3a', '7c']);
  });
  it('numéros égaux : l’ordre de la liste est tenu, aucun numéro inventé', () => {
    const same = [perf('a', 1), perf('c', 1), perf('d', 2)];
    expect(view(applyRunningOrder(same, ['d', 'c', 'a']))).toEqual(['1d', '1c', '2a']);
  });
});

describe('tirage', () => {
  it('hasard injecté : même suite, même ordre ; prestations prévues seulement', () => {
    expect(drawRunningOrder(perfs, () => 0)).toEqual(['c', 'd', 'a']);
    expect(drawRunningOrder(perfs, () => 0.999)).toEqual(['a', 'c', 'd']);
  });
  it('chaque ordre possible sort une fois sur les six tirages équiprobables', () => {
    const seen = new Set<string>();
    for (const i of [0, 1, 2])
      for (const j of [0, 1]) {
        const values = [(i + 0.5) / 3, (j + 0.5) / 2];
        seen.add(drawRunningOrder(perfs, () => values.shift()!).join(''));
      }
    expect(seen.size).toBe(6);
  });
});

describe('rejeu', () => {
  afterEach(() => vi.restoreAllMocks());
  const ev = (type: string, payload: Record<string, unknown>) => ({ type, payload });
  const registered = ['a', 'b', 'c'].map((id, i) =>
    ev(E.performanceRegistered, { performanceId: id, title: id, order: i + 1, fencerIds: [] })
  );

  it('sans événement d’ordre (journal ancien) : ordre d’inscription', () => {
    expect(view(projectArtistic(registered).performances)).toEqual(['1a', '2b', '3c']);
  });
  it('ordre du journal relu tel quel, sans hasard ; écran public suivi', () => {
    const random = vi.spyOn(Math, 'random');
    const state = projectArtistic([
      ...registered,
      ev(E.statusChanged, { performanceId: 'b', status: 'called' }),
      ev(E.runningOrderSet, { performanceIds: ['c', 'a'] }),
    ]);
    expect(view(state.performances)).toEqual(['1c', '2b', '3a']);
    expect(publicViewOf(state).next?.performanceId).toBe('c');
    expect(random).not.toHaveBeenCalled();
  });
  it('une prestation inscrite ensuite garde son numéro, à la suite', () => {
    const late = ev(E.performanceRegistered, {
      performanceId: 'd',
      title: 'd',
      order: 4,
      fencerIds: [],
    });
    const set = ev(E.runningOrderSet, { performanceIds: ['c', 'b', 'a'] });
    expect(view(projectArtistic([...registered, set, late]).performances)).toEqual([
      '1c',
      '2b',
      '3a',
      '4d',
    ]);
  });
});
