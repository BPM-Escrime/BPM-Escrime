// @vitest-environment jsdom
/**
 * Une épreuve est artistique quand son journal porte un profil (docs/adr/0088) : lecture par
 * getArtisticState ; échec de lecture : épreuve sportive.
 */
import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const { client } = vi.hoisted(() => ({ client: { query: vi.fn() } }));
vi.mock('../api/BpmClientContext', () => ({ useBpmClient: () => client }));

import { useIsArtistic } from './useArtisticState';

describe('useIsArtistic', () => {
  it('null pendant la lecture, puis vrai si le profil est posé', async () => {
    client.query.mockResolvedValueOnce({ profile: { profileId: 'laser-asl-ffe-2026-2027' } });
    const { result } = renderHook(() => useIsArtistic('c1'));
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toBe(true));
    expect(client.query).toHaveBeenCalledWith('getArtisticState', { competitionId: 'c1' });
  });
  it('faux sans profil, faux si la lecture échoue', async () => {
    client.query.mockResolvedValueOnce({ profile: null });
    const a = renderHook(() => useIsArtistic('c2'));
    await waitFor(() => expect(a.result.current).toBe(false));
    client.query.mockRejectedValueOnce(new Error('boom'));
    const b = renderHook(() => useIsArtistic('c3'));
    await waitFor(() => expect(b.result.current).toBe(false));
  });
});
