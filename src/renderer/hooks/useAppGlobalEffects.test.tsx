// @vitest-environment jsdom
/**
 * Formule changée hors de l'écran (agent MCP) ou par l'éditeur : l'épreuve ouverte reprend la
 * version en base dès le signal `competitions:changed` du moteur, sans réouverture (#1948, G3c).
 */
import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { BpmClientProvider } from '../api/BpmClientContext';
import { PlatformProvider } from '../platform/PlatformContext';
import { fakePlatform } from '../../shared/platform/testing';
import { useAppGlobalEffects } from './useAppGlobalEffects';
import type { BpmClient } from '../../shared/api/client';
import type { Competition } from '../../shared/types';
import type { OpenCompetition } from './useAppState';

type Listener = (e: { type: string; competitionId?: string }) => void;

const formulaWith = (kinds: string[]) => ({
  phases: kinds.map((kind, i) => ({ id: `p${i}`, kind })),
});

const dto = (kinds: string[]) => ({
  id: 'c1',
  title: 'Fleuret',
  shortTitle: null,
  date: '2026-11-29',
  location: null,
  organizer: null,
  weapon: 'F',
  gender: 'M',
  category: 'SEN',
  championship: null,
  color: null,
  isTeamEvent: false,
  status: 'draft',
  fencerCount: null,
  settings: { formula: formulaWith(kinds) },
  createdAt: '2026-11-29',
  updatedAt: '2026-11-29',
});

/** Client simulé : abonnement capturé, getCompetition renvoie la formule « en base » */
function fakeClient() {
  const listeners: Listener[] = [];
  let stored = ['pool', 'tableau'];
  const client = {
    subscribe: vi.fn((_name: string, _input: unknown, cb: Listener) => {
      listeners.push(cb);
      return () => undefined;
    }),
    query: vi.fn(async (name: string) => {
      if (name === 'getCompetition') return dto(stored);
      throw new Error(name);
    }),
  } as unknown as BpmClient;
  return {
    client,
    write: (kinds: string[]) => (stored = kinds),
    emit: (e: { type: string; competitionId?: string }) => listeners.forEach(l => l(e)),
  };
}

const kindsOf = (c: Competition | null) =>
  (c?.settings?.formula?.phases ?? []).map(p => p.kind).join(',');

function Host() {
  const [current, setCurrent] = useState<Competition | null>({
    id: 'c1',
    title: 'Fleuret',
    fencers: [{ id: 'f1' }],
    settings: { formula: formulaWith(['pool', 'tableau']) },
  } as unknown as Competition);
  const [open, setOpen] = useState<OpenCompetition[]>([
    { competition: current! } as unknown as OpenCompetition,
  ]);
  useAppGlobalEffects({
    loadCompetitions: vi.fn(),
    toggleCommandPalette: vi.fn(),
    setCurrentCompetition: setCurrent,
    setOpenCompetitions: setOpen,
  });
  return (
    <>
      <p data-testid="current">{kindsOf(current)}</p>
      <p data-testid="tab">{kindsOf(open[0].competition)}</p>
      <p data-testid="fencers">{current?.fencers?.length ?? 0}</p>
    </>
  );
}

describe('useAppGlobalEffects : formule relue après un changement du moteur', () => {
  it('competitions:changed : épreuve ouverte et onglet reprennent la formule en base', async () => {
    const { client, write, emit } = fakeClient();
    render(
      <PlatformProvider platform={fakePlatform()}>
        <BpmClientProvider client={client}>
          <Host />
        </BpmClientProvider>
      </PlatformProvider>
    );
    expect(screen.getByTestId('current')).toHaveTextContent('pool,tableau');
    // updateCompetitionFormula par le MCP : plus de poule
    write(['tableau']);
    await act(async () => emit({ type: 'competitions:changed', competitionId: 'c1' }));
    expect(screen.getByTestId('current')).toHaveTextContent(/^tableau$/);
    expect(screen.getByTestId('tab')).toHaveTextContent(/^tableau$/);
    // Tireurs de l'écran gardés (getCompetition ne les porte pas)
    expect(screen.getByTestId('fencers')).toHaveTextContent('1');
  });

  it('autre épreuve ou autre signal : rien n’est relu', async () => {
    const { client, write, emit } = fakeClient();
    render(
      <PlatformProvider platform={fakePlatform()}>
        <BpmClientProvider client={client}>
          <Host />
        </BpmClientProvider>
      </PlatformProvider>
    );
    write(['tableau']);
    await act(async () => emit({ type: 'session:changed', competitionId: 'c1' }));
    await act(async () => emit({ type: 'competitions:changed', competitionId: 'c2' }));
    expect(screen.getByTestId('current')).toHaveTextContent('pool,tableau');
  });
});
