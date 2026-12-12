// @vitest-environment jsdom
/**
 * Menu natif de l'épreuve (#1599) : archives .bpf et photos, données par le contrat puis
 * enregistrées par la plateforme (ADR-0021). Poste client (#2725) : fonctions du poste serveur,
 * indication sans appel ; refus du contrat : toast d'erreur, plus d'échec silencieux.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { BpmClient } from '../../shared/api/client';
import { ApiError } from '../../shared/api/client';
import { BpmClientProvider } from '../api/BpmClientContext';

const toast = vi.hoisted(() => ({
  showToast: vi.fn(),
  showActionableError: vi.fn(),
}));
vi.mock('../components/Toast', () => ({ useToast: () => toast }));
vi.mock('./useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
const menu = vi.hoisted(() => ({ handlers: null as null | Record<string, unknown> }));
vi.mock('./useMenuEvents', () => ({
  useMenuEvents: (h: Record<string, unknown>) => {
    menu.handlers = h;
  },
}));

import { useCompetitionMenu } from './useCompetitionMenu';

const FILE_OPS = ['getFencersArchive', 'getFencerPhotosArchive'];

function clientWith(status: 'disconnected' | 'connected') {
  const query = vi.fn(async (name: string) => {
    if (name === 'getClientConnection') return { status };
    throw new ApiError('unavailable', 'Fonction réservée au poste serveur');
  });
  const client = {
    query,
    call: vi.fn(),
    subscribe: vi.fn(() => () => undefined),
  } as unknown as BpmClient;
  return { client, query };
}

function renderMenu(client: BpmClient) {
  renderHook(
    () =>
      useCompetitionMenu({
        competitionId: 'c1',
        currentPhase: 'checkin' as never,
        fencers: [],
        hasPools: false,
        overallRanking: [],
        finalResults: [],
        isLaserSabre: false,
        exports: {} as never,
        loadFencers: vi.fn(),
        setImportData: vi.fn(),
        setShowPropertiesModal: vi.fn(),
        setShowAddFencerModal: vi.fn(),
      }),
    {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <BpmClientProvider client={client}>{children}</BpmClientProvider>
      ),
    }
  );
  return menu.handlers as Record<string, () => Promise<void>>;
}

describe('menu natif : archives .bpf et photos (#2725)', () => {
  beforeEach(() => {
    toast.showToast.mockReset();
    toast.showActionableError.mockReset();
  });

  it('poste client : indication « poste serveur », aucun appel au contrat', async () => {
    const { client, query } = clientWith('connected');
    renderMenu(client);
    await waitFor(() => expect(query).toHaveBeenCalledWith('getClientConnection', {}));
    await new Promise(r => setTimeout(r, 0));
    const h = menu.handlers as Record<string, () => Promise<void>>;
    await h.onExportFencersBpf();
    await h.onExportPhotos();
    expect(toast.showToast).toHaveBeenCalledWith('client.server_only', 'warning');
    expect(toast.showToast).toHaveBeenCalledTimes(2);
    expect(query.mock.calls.filter(c => FILE_OPS.includes(c[0] as string))).toEqual([]);
  });

  it('poste seul : refus du contrat affiché, plus d’échec silencieux', async () => {
    const { client, query } = clientWith('disconnected');
    renderMenu(client);
    await waitFor(() => expect(query).toHaveBeenCalledWith('getClientConnection', {}));
    await new Promise(r => setTimeout(r, 0));
    const h = menu.handlers as Record<string, () => Promise<void>>;
    await h.onExportFencersBpf();
    await h.onExportPhotos();
    expect(toast.showActionableError).toHaveBeenCalledWith(
      'fencerList.bpf_export_error',
      expect.any(ApiError)
    );
    expect(toast.showActionableError).toHaveBeenCalledWith(
      'fencerList.export_error',
      expect.any(ApiError)
    );
    expect(query.mock.calls.map(c => c[0])).toEqual(
      expect.arrayContaining(['getFencersArchive', 'getFencerPhotosArchive'])
    );
  });
});
