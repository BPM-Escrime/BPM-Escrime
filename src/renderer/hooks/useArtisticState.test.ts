// @vitest-environment jsdom
/**
 * Une épreuve est artistique quand son journal porte un profil (docs/adr/0088) : lecture par
 * getArtisticState ; échec de lecture : épreuve sportive.
 */
import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const { client } = vi.hoisted(() => ({ client: { query: vi.fn() } }));
vi.mock('../api/BpmClientContext', () => ({ useBpmClient: () => client }));
vi.mock('../contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('./useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { useArtisticState, useIsArtistic } from './useArtisticState';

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

describe('useArtisticState : comptes à lier aux juges (ADR-0097 § 5)', () => {
  const answer = (accounts: Promise<unknown>) =>
    client.query.mockImplementation((name: string) => {
      if (name === 'getArtisticState') return Promise.resolve({ profile: null });
      if (name === 'listArtisticProfiles') return Promise.resolve([]);
      if (name === 'listArtisticJudgeAccounts') return accounts;
      return Promise.reject(new Error(`inattendu : ${name}`));
    });

  it('lit listArtisticJudgeAccounts, jamais listStationAccounts', async () => {
    client.query.mockReset();
    answer(Promise.resolve([{ accountId: 'a1', login: 'juge1' }]));
    const { result } = renderHook(() => useArtisticState('c1'));
    await waitFor(() =>
      expect(result.current.accounts).toEqual([{ accountId: 'a1', login: 'juge1' }])
    );
    expect(client.query).toHaveBeenCalledWith('listArtisticJudgeAccounts', { competitionId: 'c1' });
    expect(client.query.mock.calls.map(c => c[0])).not.toContain('listStationAccounts');
  });

  it('requête refusée : pas de liaison, l’écran se charge quand même', async () => {
    client.query.mockReset();
    answer(Promise.reject(new Error('permission_denied')));
    const { result } = renderHook(() => useArtisticState('c1'));
    await waitFor(() => expect(result.current.profiles).toEqual([]));
    await waitFor(() => expect(result.current.state).not.toBeNull());
    expect(result.current.accounts).toEqual([]);
  });
});
