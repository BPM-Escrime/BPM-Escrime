// @vitest-environment jsdom
/** Cartons d'un match à l'écran : « groupe à compléter », annulation, noir sans bouton (ADR-0104) */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MatchCardsPanel } from './MatchCardsPanel';
import { BpmClientProvider } from '../../api/BpmClientContext';
import type { BpmClient } from '../../../shared/api/client';

vi.mock('../Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

afterEach(cleanup);

describe('MatchCardsPanel', () => {
  it('carton du tireur B : redonné côté B', async () => {
    const query = vi.fn(async (op: string) =>
      op === 'getCompetition'
        ? { weapon: 'E' }
        : [{ id: 'c1', fencerId: 'b', cardType: 'yellow', cardGroup: null }]
    );
    const call = vi.fn(async () => ({}));
    render(
      <BpmClientProvider client={{ query, call } as unknown as BpmClient}>
        <MatchCardsPanel
          competitionId="e1"
          matchId="m1"
          fencers={[
            { id: 'a', name: 'Dupont' },
            { id: 'b', name: 'Martin' },
          ]}
        />
      </BpmClientProvider>
    );
    const select = await screen.findByRole('combobox', { name: 'matchCards.reason' });
    await waitFor(() => expect(select.querySelectorAll('option').length).toBeGreaterThan(1));
    fireEvent.change(select, { target: { value: 'fie_body_contact' } });
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith(
        'giveMatchCard',
        expect.objectContaining({ side: 'B', reason: 'fie_body_contact' })
      )
    );
  });

  it('liste, « groupe à compléter », annulation par cancelMatchCard ; le noir ne s’annule pas', async () => {
    const card = (id: string, cardType: string, cardGroup: number | null) => ({
      id,
      fencerId: 'a',
      cardType,
      cardGroup,
    });
    const query = vi.fn(async (op: string) =>
      op === 'getCompetition'
        ? { weapon: 'E' }
        : [card('c1', 'yellow', null), card('c2', 'black', 1)]
    );
    const call = vi.fn(async () => ({}));
    render(
      <BpmClientProvider client={{ query, call } as unknown as BpmClient}>
        <MatchCardsPanel
          competitionId="e1"
          matchId="m1"
          fencers={[{ id: 'a', name: 'Dupont' }, null]}
        />
      </BpmClientProvider>
    );
    expect(await screen.findByText(/matchCards.to_complete/)).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: 'matchCards.cancel' });
    expect(buttons).toHaveLength(1);
    const select = screen.getByRole('combobox', { name: 'matchCards.reason' });
    await waitFor(() => expect(select.querySelectorAll('option').length).toBeGreaterThan(1));
    fireEvent.change(select, { target: { value: 'fie_body_contact' } });
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('giveMatchCard', {
        competitionId: 'e1',
        matchId: 'm1',
        side: 'A',
        reason: 'fie_body_contact',
      })
    );
    fireEvent.click(buttons[0]);
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('cancelMatchCard', {
        competitionId: 'e1',
        matchId: 'm1',
        cardId: 'c1',
      })
    );
  });
});
