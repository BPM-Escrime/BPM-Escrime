// @vitest-environment jsdom
/**
 * Relecture de l'avancement de l'accueil (#2533, docs/adr/0062) : une requête par relecture,
 * pour toutes les cartes, et relecture au retour sur la fenêtre.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';

const query = vi.fn(async () => [
  { competitionId: 'c1', phase: { kind: 'pools', round: 1 }, matchesEntered: 0, matchesTotal: 4 },
]);
// Client stable, comme celui du contexte (un nouvel objet à chaque rendu relancerait l'effet)
const client = { query };
vi.mock('../api/BpmClientContext', () => ({ useBpmClient: () => client }));

import { useCompetitionProgress } from './useCompetitionProgress';

beforeEach(() => {
  vi.useFakeTimers();
  query.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useCompetitionProgress', () => {
  it('une seule requête à chaque relecture, quel que soit le nombre de cartes', async () => {
    const { result } = renderHook(() => useCompetitionProgress(true, 3));
    await act(async () => {});
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith('listCompetitionProgress', {});
    expect(result.current.get('c1')?.matchesTotal).toBe(4);
  });

  it('relit toutes les 5 s', async () => {
    renderHook(() => useCompetitionProgress(true, 3));
    await act(async () => {});
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('relit au retour sur la fenêtre (focus)', async () => {
    renderHook(() => useCompetitionProgress(true, 3));
    await act(async () => {});
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('inactif sans épreuve : aucune requête', async () => {
    renderHook(() => useCompetitionProgress(false, 0));
    await act(async () => {});
    expect(query).not.toHaveBeenCalled();
  });
});
