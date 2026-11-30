// @vitest-environment jsdom
/**
 * Classement du tableau de l'écran (docs/adr/0040) : choix des ex aequo fait au passage au
 * tableau, puis coupe figée par le tableau tiré (classement, PDF, résultats).
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { BpmClientProvider } from '../../api/BpmClientContext';
import type { BpmClient } from '../../../shared/api/client';
import { useClosedBarrageOrder } from './useClosedBarrageOrder';
import type { PoolRanking } from '../../../shared/types';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { setTableauTies } from '../tableauTiesChoice';
import { useScreenTableauRanking } from './useScreenTableauRanking';

const r = (id: string, rank: number, entry: number) =>
  ({ fencer: { id, ranking: entry, status: 'Q' }, rank }) as unknown as PoolRanking;
// a seul en tête ; b, c, d ex aequo à la 2e place pour 1 place (rang d'entrée : c, d, b)
const overall = [r('a', 1, 4), r('b', 2, 3), r('c', 2, 1), r('d', 2, 2)];
const options = {
  isRapieres: false,
  rapieresTableauMode: undefined,
  poolWinnersOnly: false,
  customFormula: undefined,
  tableauQualification: { mode: 'fixed_count' as const, count: 2 },
  postPoolSplitCriteria: undefined,
  activeSplitGroup: null,
  splitOffCompetitionIds: undefined,
};
const ids = (x: PoolRanking[]) => x.map(y => y.fencer.id);

describe('useScreenTableauRanking (ADR-0040)', () => {
  it('choix au passage au tableau appliqué, puis coupe figée par le tableau tiré', () => {
    setTableauTies('k', undefined);
    const { result, rerender } = renderHook(
      ({ matches }: { matches: TableauMatch[] }) =>
        useScreenTableauRanking({
          competitionId: 'k',
          overallRanking: overall,
          pools: [],
          tableauMatches: matches,
          options,
        }),
      { initialProps: { matches: [] as TableauMatch[] } }
    );
    // Formule : tous les ex aequo
    expect(ids(result.current)).toEqual(['a', 'b', 'c', 'd']);
    // Choix « initial_ranking » au passage au tableau
    act(() => setTableauTies('k', 'initial_ranking'));
    expect(ids(result.current)).toEqual(['a', 'c']);
    // Tableau tiré avec ce choix, puis choix perdu (rechargement) : coupe figée par le tableau
    const drawn = [{ fencerA: { id: 'a' }, fencerB: { id: 'c' } }] as unknown as TableauMatch[];
    act(() => setTableauTies('k', undefined));
    rerender({ matches: drawn });
    expect(ids(result.current)).toEqual(['a', 'c']);
  });

  it('« draw » : tirage fait une fois au choix, le même à chaque calcul', () => {
    let k = 0;
    const seq = [0, 0.9, 0.5, 0.1];
    setTableauTies('d', 'draw', () => seq[k++ % seq.length]);
    const { result, rerender } = renderHook(
      ({ n }: { n: number }) =>
        useScreenTableauRanking({
          competitionId: 'd',
          overallRanking: overall.slice(0, n),
          pools: [],
          tableauMatches: [],
          options,
        }),
      { initialProps: { n: 4 } }
    );
    const first = ids(result.current);
    expect(first).toHaveLength(2);
    expect(first[0]).toBe('a');
    rerender({ n: 4 });
    rerender({ n: 4 });
    expect(ids(result.current)).toEqual(first);
  });
});

describe('useScreenTableauRanking : barrage joué (docs/adr/0049)', () => {
  it('ordre du barrage clos lu par useClosedBarrageOrder : l’écran coupe comme le moteur', async () => {
    setTableauTies('b', 'barrage');
    // Barrage clos de la coupe « poules » : d, puis b, puis c
    const barrage = {
      barrageId: 'x',
      phase: 'poules',
      bar: 2,
      places: 1,
      fencerIds: ['b', 'c', 'd'],
      maxScore: 5,
      order: ['d', 'b', 'c'],
      pool: { id: 'x', number: 1, fencers: [], matches: [] },
    };
    const query = vi.fn(async () => ({ state: { barrages: [barrage] } }));
    const subscribe = vi.fn(() => () => undefined);
    const client = { query, subscribe } as unknown as BpmClient;
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(BpmClientProvider, { client } as never, children);
    const { result } = renderHook(
      () => {
        const barrageOrder = useClosedBarrageOrder('b', 'poules');
        return useScreenTableauRanking({
          competitionId: 'b',
          overallRanking: overall,
          pools: [],
          tableauMatches: [],
          options: { ...options, barrageOrder },
        });
      },
      { wrapper }
    );
    // Avant lecture de l'état : tous les ex aequo ; ensuite, le vainqueur du barrage seul
    await waitFor(() => expect(ids(result.current)).toEqual(['a', 'd']));
    expect(query).toHaveBeenCalledWith('getCompetitionState', { competitionId: 'b' });
    setTableauTies('b', undefined);
  });
});
