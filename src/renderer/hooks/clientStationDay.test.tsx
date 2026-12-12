// @vitest-environment jsdom
/**
 * Poste client (#2725, docs/adr/0029) : la journée multi-épreuves est sur le poste serveur. Ses
 * lectures sont des fonctions du poste, jamais relayées : le client ne les lit pas, plutôt que
 * de montrer un faux « rien à signaler » (conflits d'arbitres, absences, heures prévues).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, renderHook, waitFor } from '@testing-library/react';
import type { BpmClient } from '../../shared/api/client';
import { BpmClientProvider } from '../api/BpmClientContext';
import { useBusyElsewhere } from './useBusyElsewhere';
import { useRefereeAbsences } from './useRefereeAbsences';
import { MatchScheduleProvider } from '../../features/matchSchedule/MatchSchedule';

const DAY_READS = ['listBusyElsewhere', 'listRefereeAbsences', 'getMatchSchedule'];

/** Client d'API : état de la connexion au poste serveur, lectures de la journée espionnées */
function clientWith(status: 'disconnected' | 'connected') {
  const query = vi.fn(async (name: string) => {
    if (name === 'getClientConnection') return { status };
    if (name === 'getMatchSchedule') return { dayId: 'j1', now: '', matches: {} };
    return {};
  });
  const client = {
    query,
    call: vi.fn(),
    subscribe: vi.fn(() => () => undefined),
  } as unknown as BpmClient;
  const dayReads = () =>
    query.mock.calls.map(c => c[0] as string).filter(n => DAY_READS.includes(n));
  return { client, query, dayReads };
}

function wrapperOf(client: BpmClient) {
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <BpmClientProvider client={client}>{children}</BpmClientProvider>
  );
  return Wrapper;
}

describe('journée multi-épreuves sur un poste client (#2725)', () => {
  beforeEach(() => {
    // Poste Electron à piloter (stationAvailable)
    (window as unknown as { electronAPI: unknown }).electronAPI = { api: {} };
  });
  afterEach(() => {
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  });

  it('poste seul : arbitres occupés, absences et heures prévues lus', async () => {
    const { client, dayReads } = clientWith('disconnected');
    const wrapper = wrapperOf(client);
    renderHook(() => useBusyElsewhere('c1'), { wrapper });
    renderHook(() => useRefereeAbsences('c1'), { wrapper });
    render(<MatchScheduleProvider competitionId="c1">{null}</MatchScheduleProvider>, { wrapper });
    await waitFor(() => expect(new Set(dayReads())).toEqual(new Set(DAY_READS)));
  });

  it('poste client : aucune lecture de la journée sur la base locale', async () => {
    const { client, query, dayReads } = clientWith('connected');
    const wrapper = wrapperOf(client);
    const busy = renderHook(() => useBusyElsewhere('c1'), { wrapper });
    const absences = renderHook(() => useRefereeAbsences('c1'), { wrapper });
    render(<MatchScheduleProvider competitionId="c1">{null}</MatchScheduleProvider>, { wrapper });
    await waitFor(() =>
      expect(query.mock.calls.filter(c => c[0] === 'getClientConnection').length).toBe(3)
    );
    // Laisse passer les effets qui suivent l'état de connexion
    await new Promise(r => setTimeout(r, 0));
    expect(dayReads()).toEqual([]);
    expect(busy.result.current).toEqual({});
    expect(absences.result.current).toEqual({});
  });
});
