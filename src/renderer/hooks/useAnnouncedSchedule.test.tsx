// @vitest-environment jsdom
/**
 * BPM - Escrime - Horaire annoncé côté écran (#2702, docs/adr/0079 §3, §9) : lecture par la
 * requête du contrat getAnnouncedSchedule, relecture à intervalle et au retour sur la fenêtre,
 * jamais bloquante.
 * Licensed under GPL-3.0
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { BpmClientProvider } from '../api/BpmClientContext';
import type { BpmClient } from '../../shared/api/client';
import type { AnnouncedSchedule } from '../../shared/types/eventDay';
import { ANNOUNCED_SCHEDULE_REFRESH_MS, useAnnouncedSchedule } from './useAnnouncedSchedule';

const schedule = (version: number): AnnouncedSchedule => ({
  competitionId: 'c1',
  version,
  publishedAt: `2026-12-15T0${version}:00:00.000Z`,
  blocks: [],
  event: null,
});

function setup(query: (op: string, input: unknown) => Promise<unknown>, id: string | undefined) {
  const client = { query: vi.fn(query) } as unknown as BpmClient & {
    query: ReturnType<typeof vi.fn>;
  };
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <BpmClientProvider client={client}>{children}</BpmClientProvider>
  );
  return { client, hook: renderHook(() => useAnnouncedSchedule(id), { wrapper }) };
}

afterEach(() => vi.useRealTimers());

describe('useAnnouncedSchedule', () => {
  it('lit getAnnouncedSchedule de l’épreuve ; null sans version publiée', async () => {
    const { client, hook } = setup(async () => schedule(1), 'c1');
    await waitFor(() => expect(hook.result.current?.version).toBe(1));
    expect(client.query).toHaveBeenCalledWith('getAnnouncedSchedule', { competitionId: 'c1' });
    const none = setup(async () => null, 'c1');
    await waitFor(() => expect(none.client.query).toHaveBeenCalled());
    expect(none.hook.result.current).toBeNull();
  });

  it('sans épreuve : aucune lecture', () => {
    const { client, hook } = setup(async () => schedule(1), undefined);
    expect(client.query).not.toHaveBeenCalled();
    expect(hook.result.current).toBeNull();
  });

  it('lecture refusée ou réponse inattendue : pas d’heure, jamais d’exception', async () => {
    const refused = setup(async () => Promise.reject(new Error('refusé')), 'c1');
    await waitFor(() => expect(refused.client.query).toHaveBeenCalled());
    expect(refused.hook.result.current).toBeNull();
    const odd = setup(async () => ({ prints: [] }), 'c1');
    await waitFor(() => expect(odd.client.query).toHaveBeenCalled());
    expect(odd.hook.result.current).toBeNull();
  });

  it('relue à intervalle : une republication est prise en compte, la même version garde l’objet', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let version = 1;
    const { hook } = setup(async () => schedule(version), 'c1');
    // Horloge simulée : les lectures se résolvent par microtâches, vidées par act
    await act(async () => {});
    expect(hook.result.current?.version).toBe(1);
    const first = hook.result.current;
    await act(async () => {
      vi.advanceTimersByTime(ANNOUNCED_SCHEDULE_REFRESH_MS);
    });
    expect(hook.result.current).toBe(first);
    version = 2;
    await act(async () => {
      vi.advanceTimersByTime(ANNOUNCED_SCHEDULE_REFRESH_MS);
    });
    expect(hook.result.current?.version).toBe(2);
  });

  it('relue au retour sur la fenêtre', async () => {
    let version = 1;
    const { hook } = setup(async () => schedule(version), 'c1');
    await waitFor(() => expect(hook.result.current?.version).toBe(1));
    version = 3;
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(hook.result.current?.version).toBe(3));
  });
});
