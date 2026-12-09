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
    await waitFor(() => expect(client.query).toHaveBeenCalledTimes(1));
    await act(async () =>
      hook.result.current.record('print', [{ kind: 'poolSheet', key: 'p1', fingerprint: 'a' }])
    );
    expect(showToast).toHaveBeenCalledWith('printTracking.record_failed', 'warning');
    expect(client.query).toHaveBeenCalledTimes(2);
    expect(client.query.mock.calls[1][0]).toBe('listPrints');
  });

  it('rien à enregistrer : aucun appel', async () => {
    const { client, hook } = setup();
    await act(async () => hook.result.current.record('print', []));
    expect(client.call).not.toHaveBeenCalled();
  });
});
