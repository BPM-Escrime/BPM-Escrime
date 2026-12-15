// @vitest-environment jsdom
/**
 * BPM - Escrime - Suivi des impressions côté écran (#2603, docs/adr/0064) : lecture listPrints,
 * relecture au signal journal:appended, enregistrement par paquets de 500, refus non bloquant
 * signalé
 * Licensed under GPL-3.0
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { BpmClientProvider } from '../api/BpmClientContext';
import type { BpmClient } from '../../shared/api/client';
import { usePrintTracking } from './usePrintTracking';

const showToast = vi.fn();
vi.mock('../components/Toast', () => ({ useToast: () => ({ showToast }) }));
vi.mock('./useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const record = (fingerprint: string) => ({
  kind: 'poolSheet',
  key: 'p1',
  fingerprint,
  output: 'print',
  at: '2026-12-09T10:00:00.000Z',
  author: null,
  source: 'local',
});

function setup(callImpl?: (op: string, input: unknown) => Promise<unknown>) {
  let listener: ((e: { type: string }) => void) | undefined;
  let prints = [record('a')];
  const client = {
    query: vi.fn(async () => ({ prints })),
    call: vi.fn(callImpl ?? (async () => ({ recorded: 1, revision: 1 }))),
    subscribe: vi.fn((_op: string, _input: unknown, cb: (e: { type: string }) => void) => {
      listener = cb;
      return () => (listener = undefined);
    }),
  } as unknown as BpmClient & {
    query: ReturnType<typeof vi.fn>;
    call: ReturnType<typeof vi.fn>;
  };
  showToast.mockClear();
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <BpmClientProvider client={client}>{children}</BpmClientProvider>
  );
  const hook = renderHook(() => usePrintTracking('c1'), { wrapper });
  return {
    client,
    hook,
    emit: (type: string) => listener?.({ type }),
    setPrints: (next: ReturnType<typeof record>[]) => (prints = next),
  };
}

describe('usePrintTracking', () => {
  it('lit les impressions, puis les relit au signal journal:appended (autres postes)', async () => {
    const { client, hook, emit, setPrints } = setup();
    await waitFor(() => expect(hook.result.current.index.get('poolSheet\u001fp1')).toHaveLength(1));
    setPrints([record('a'), record('b')]);
    await act(async () => emit('journal:appended'));
    await waitFor(() => expect(hook.result.current.index.get('poolSheet\u001fp1')).toHaveLength(2));
    expect(client.subscribe).toHaveBeenCalledWith(
      'onCompetitionEvents',
      { competitionId: 'c1' },
      expect.any(Function)
    );
    // Autre signal : pas de relecture
    const reads = client.query.mock.calls.length;
    await act(async () => emit('other'));
    expect(client.query.mock.calls.length).toBe(reads);
  });

  // Horaire annoncé (docs/adr/0079 §9) : même source pour imprimer et pour l'état affiché
  it('expose l’horaire annoncé de l’épreuve, lu par getAnnouncedSchedule', async () => {
    const schedule = {
      competitionId: 'c1',
      version: 2,
      publishedAt: '2026-12-15T06:00:00.000Z',
      blocks: [],
      event: null,
    };
    const { client, hook } = setup();
    client.query.mockImplementation(async (op: string) =>
      op === 'getAnnouncedSchedule' ? schedule : { prints: [record('a')] }
    );
    const again = renderHook(() => usePrintTracking('c1'), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <BpmClientProvider client={client}>{children}</BpmClientProvider>
      ),
    });
    await waitFor(() => expect(again.result.current.schedule).toEqual(schedule));
    expect(client.query).toHaveBeenCalledWith('getAnnouncedSchedule', { competitionId: 'c1' });
    expect(hook.result.current.index).toBeDefined();
  });

  it('enregistre par paquets de 500 documents (borne du contrat)', async () => {
    const { client, hook } = setup();
    const docs = Array.from({ length: 1201 }, (_, i) => ({
      kind: 'tableauMatchSheet' as const,
      key: `m${i}`,
      fingerprint: 'x',
    }));
    await act(async () => hook.result.current.record('pdf', docs));
    const sizes = client.call.mock.calls.map(
      ([, input]) => (input as { documents: unknown[] }).documents.length
    );
    expect(sizes).toEqual([500, 500, 201]);
    expect(client.call.mock.calls[0][0]).toBe('recordPrint');
    expect((client.call.mock.calls[0][1] as { output: string }).output).toBe('pdf');
  });

  it('refus du moteur (droit, bail) : jamais bloquant, avertissement affiché, état relu', async () => {
    const { client, hook } = setup(async () => {
      throw new Error('lease_required');
    });
    // Lectures des impressions seulement : l'horaire annoncé est lu à part (docs/adr/0079 §9)
    const reads = () => client.query.mock.calls.filter(([op]) => op === 'listPrints');
    await waitFor(() => expect(reads()).toHaveLength(1));
    await act(async () =>
      hook.result.current.record('print', [{ kind: 'poolSheet', key: 'p1', fingerprint: 'a' }])
    );
    expect(showToast).toHaveBeenCalledWith('printTracking.record_failed', 'warning');
    expect(reads()).toHaveLength(2);
  });

  it('rien à enregistrer : aucun appel', async () => {
    const { client, hook } = setup();
    await act(async () => hook.result.current.record('print', []));
    expect(client.call).not.toHaveBeenCalled();
  });
});
