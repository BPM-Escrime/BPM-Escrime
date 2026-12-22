/**
 * Page publique des résultats : classement final générique (docs/adr/0043 amendée, F4d), comme
 * l'écran, les exports et le moteur : le tableau, puis les non-qualifiés dans l'ordre des poules ;
 * un exclu au bas sans rang, les autres renumérotés.
 */
import { describe, it, expect } from 'vitest';
import { FencerStatus } from '../../../shared/types';
import { kioskFinalResults, publicFinalResults } from './resultsRoutes';

const fe = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  lastName: id,
  firstName: id,
  club: 'C',
  status: FencerStatus.CHECKED_IN,
  ...extra,
});
const row = (id: string, rank: number, extra: Record<string, unknown> = {}) => ({
  fencer: fe(id, extra),
  rank,
});
const out = (list: Array<{ rank: number | null; fencer: { id: string } | null; group?: string }>) =>
  list.map(r => `${r.group ?? ''}${r.fencer?.id}:${r.rank}`);

describe('publicFinalResults', () => {
  const overall = [row('a', 1), row('b', 2), row('c', 3), row('d', 4), row('e', 5)];

  it('aucun résultat de tableau : pas de classement final', () => {
    expect(publicFinalResults({ overallRanking: overall } as never)).toEqual([]);
  });

  it('le tableau, puis les non-qualifiés dans l’ordre des poules', () => {
    const list = publicFinalResults({
      overallRanking: overall,
      finalResults: [row('c', 1), row('a', 2)],
    } as never);
    expect(out(list)).toEqual(['c:1', 'a:2', 'b:3', 'd:4', 'e:5']);
    // Tireur réduit : identité et club seulement
    expect(list[0].fencer).toEqual({ id: 'c', lastName: 'c', firstName: 'c', club: 'C' });
  });

  it('exclu, même après son entrée au tableau : au bas sans rang, les autres renumérotés', () => {
    const list = publicFinalResults({
      overallRanking: overall,
      finalResults: [row('c', 1), row('a', 2, { status: FencerStatus.EXCLUDED }), row('b', 3)],
    } as never);
    expect(out(list)).toEqual(['c:1', 'b:2', 'd:3', 'e:4', 'a:null']);
  });

  it('liste courante : le statut du tireur est rafraîchi', () => {
    const list = publicFinalResults(
      { overallRanking: overall, finalResults: [row('c', 1), row('a', 2)] } as never,
      [{ id: 'a', status: FencerStatus.EXCLUDED }]
    );
    expect(out(list)).toEqual(['c:1', 'b:2', 'd:3', 'e:4', 'a:null']);
  });

  it('tireurs passés dans une branche : hors du classement d’origine (ADR-0039, #2824)', () => {
    const list = publicFinalResults({
      overallRanking: overall,
      finalResults: [row('c', 1), row('a', 2)],
      splitHistory: [{ label: 'B', competitionId: 'x', fencerIds: ['b', 'd'] }],
    } as never);
    expect(out(list)).toEqual(['c:1', 'a:2', 'e:3']);
  });

  it('scission sans résultat de tableau : les tireurs restés dans l’origine sont classés (Q5)', () => {
    const list = publicFinalResults({
      overallRanking: overall,
      finalResults: [],
      splitHistory: [{ label: 'B', competitionId: 'x', fencerIds: ['a', 'b', 'c'] }],
    } as never);
    expect(out(list)).toEqual(['d:1', 'e:2']);
  });

  it('tableaux des groupes : chaque groupe avec ses non-qualifiés', () => {
    const everyone = [
      row('f1', 1, { gender: 'F' }),
      row('m1', 2, { gender: 'M' }),
      row('f2', 3, { gender: 'F' }),
      row('m2', 4, { gender: 'M' }),
      row('f3', 5, { gender: 'F' }),
    ];
    const list = publicFinalResults({
      overallRanking: everyone,
      groupTableaux: {
        F: {
          tableauMatches: [],
          consolationBrackets: [],
          finalResults: [row('f2', 1), row('f1', 2)],
        },
        M: { tableauMatches: [], consolationBrackets: [], finalResults: [row('m1', 1)] },
      },
    } as never);
    expect(out(list)).toEqual(['Ff2:1', 'Ff1:2', 'Ff3:3', 'Mm1:1', 'Mm2:2']);
  });
});

describe('kioskFinalResults (/api/bracket)', () => {
  const overall = [row('a', 1), row('b', 2), row('c', 3), row('d', 4)];

  it('même classement que la page publique : non-qualifiés compris, exclu au bas sans rang', () => {
    const state = { overallRanking: overall, finalResults: [row('a', 1), row('b', 2)] };
    const fencers = [fe('a'), fe('b', { status: FencerStatus.EXCLUDED }), fe('c'), fe('d')];
    const list = kioskFinalResults(state as never, fencers as never);
    expect(out(list)).toEqual(out(publicFinalResults(state as never, fencers as never)));
    expect(out(list)).toEqual(['a:1', 'c:2', 'd:3', 'b:null']);
  });

  it('tableau principal seulement : les classements des groupes restent hors du kiosque', () => {
    const state = {
      overallRanking: overall,
      finalResults: [row('a', 1), row('b', 2)],
      groupTableaux: { F: { finalResults: [row('c', 1), row('d', 2)] } },
    };
    expect(kioskFinalResults(state as never).every(r => !('group' in r))).toBe(true);
  });
});

/**
 * Même règle que le moteur (`originFinalRanking`, #2824) : tableau arrêté (ADR-0037, Q5), entrées
 * directes (ADR-0048) et `abandonLast` (ADR-0083). Qualificative, tableau arrêté, nationale.
 */
describe('publicFinalResults : classement d’origine (#2824)', () => {
  const stage = {
    kind: 'tableau',
    stopAt: 2,
    matches: [
      { id: 'm1', round: 4, fencerA: fe('a'), fencerB: fe('d') },
      { id: 'm2', round: 4, fencerA: fe('b'), fencerB: fe('c') },
    ],
    eliminated: [
      { fencerId: 'c', round: 4, seed: 3 },
      { fencerId: 'd', round: 4, seed: 4 },
    ],
  };
  const ranked = (...ids: string[]) => ids.map((id, i) => row(id, i + 1));
  const competition = (abandonLast: boolean) =>
    ({
      weapon: 'E',
      settings: {
        formula: {
          version: 2,
          general: {},
          phases: [
            { kind: 'pool', id: 'q' },
            { kind: 'tableau', id: 'tq', stopAt: 2 },
            {
              kind: 'pool',
              id: 'n',
              abandonLast,
              entries: [
                { from: 'initial', ranks: { from: 1, to: 1 } },
                { from: 'q', ranks: { from: 1, fill: true } },
              ],
            },
            { kind: 'tableau', id: 't' },
          ],
        },
      },
    }) as never;

  it('éliminés du tableau arrêté avant les éliminés des poules (Q5)', () => {
    const list = publicFinalResults({
      overallRanking: ranked('a', 'b', 'e', 'c', 'd'),
      finalResults: ranked('a', 'b'),
      stageHistory: [stage],
    } as never);
    expect(out(list)).toEqual(['a:1', 'b:2', 'c:3', 'd:4', 'e:5']);
  });

  it('entrée directe éliminée après le tableau arrêté : devant ses éliminés (ADR-0048)', () => {
    const state = {
      overallRanking: ranked('a', 'b', 'e', 'c', 'd', 'z'),
      finalResults: ranked('a', 'b'),
      stageHistory: [stage],
    };
    const fencers = ['z', 'a', 'b', 'c', 'd', 'e'].map((id, i) => fe(id, { ranking: i + 1 }));
    const list = publicFinalResults(state as never, fencers as never, competition(false));
    expect(out(list)).toEqual(['a:1', 'b:2', 'z:3', 'c:4', 'd:5', 'e:6']);
    expect(out(kioskFinalResults(state as never, fencers as never, competition(false)))).toEqual(
      out(list)
    );
  });

  it('abandon d’un tireur issu d’une phase antérieure : dernier de la phase (ADR-0083)', () => {
    const gone = { status: FencerStatus.ABANDONED };
    const pool = (ids: string[]) => ({
      fencers: ids.map(id => fe(id, id === 'a' ? gone : {})),
      matches: [],
    });
    const list = publicFinalResults(
      {
        overallRanking: ranked('a', 'b', 'x', 'e'),
        finalResults: ranked('b'),
        poolHistory: [[pool(['a', 'b', 'x', 'e'])]],
        pools: [pool(['a', 'b', 'x'])],
      } as never,
      [fe('a', gone), fe('b'), fe('x'), fe('e')] as never,
      competition(true)
    );
    expect(out(list)).toEqual(['b:1', 'x:2', 'a:3', 'e:4']);
  });
});
