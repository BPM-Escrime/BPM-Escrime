// @vitest-environment jsdom
/**
 * Réglage « gâteau d'anniversaire » du Mode Club (#2681) : lu sur le poste, activé par défaut.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { BpmClient } from '../../../shared/api/client';
import { BpmClientProvider } from '../../api/BpmClientContext';
import { useClubBirthdayCake } from './useClubBirthdayCake';

const wrapper = (client: BpmClient) => {
  const W = ({ children }: { children: React.ReactNode }) => (
    <BpmClientProvider client={client}>{children}</BpmClientProvider>
  );
  return W;
};

afterEach(() => {
  delete (window as { electronAPI?: unknown }).electronAPI;
});

describe('useClubBirthdayCake', () => {
  it('poste : le réglage éteint masque le gâteau', async () => {
    (window as { electronAPI?: unknown }).electronAPI = { api: {} };
    const client = {
      query: vi.fn(async () => ({ clubBirthdayCake: false })),
      call: vi.fn(),
    } as unknown as BpmClient;
    const { result } = renderHook(() => useClubBirthdayCake(), { wrapper: wrapper(client) });
    await waitFor(() => expect(client.query).toHaveBeenCalledWith('getStationSettings', {}));
    await waitFor(() => expect(result.current).toBe(false));
  });

  it('hors poste : gâteau affiché par défaut', () => {
    const client = { query: vi.fn(), call: vi.fn() } as unknown as BpmClient;
    const { result } = renderHook(() => useClubBirthdayCake(), { wrapper: wrapper(client) });
    expect(result.current).toBe(true);
    expect(client.query).not.toHaveBeenCalled();
  });
});
