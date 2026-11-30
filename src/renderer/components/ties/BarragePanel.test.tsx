// @vitest-environment jsdom
/**
 * Poule de barrage à l'écran (docs/adr/0049) : affichée seulement avec un barrage dans l'état,
 * matchs listés, saisie par recordScore, classement affiché une fois clos ; relance d'un barrage
 * ouvert (replace, confirmée dans la page).
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

import { BarragePanel } from './BarragePanel';
import { BpmClientProvider } from '../../api/BpmClientContext';
import type { BpmClient } from '../../../shared/api/client';
import { barragePool, type BarrageState } from '../../../shared/domain/ranking/barrage';
import type { Fencer } from '../../../shared/types';

const fencers = ['a', 'b'].map(id => ({ id, lastName: id.toUpperCase(), firstName: '' }) as Fencer);
const state = (order?: string[]): BarrageState => ({
  barrageId: 'b1',
  phase: 'poules',
  bar: 3,
  places: 1,
  fencerIds: ['a', 'b'],
  maxScore: 5,
  pool: barragePool({
    barrageId: 'b1',
    fencers,
    matches: [{ matchId: 'm1', fencerAId: 'a', fencerBId: 'b' }],
    now: new Date(),
  }),
  ...(order ? { order, drawn: false } : {}),
});

const mount = (barrage: BarrageState | undefined) => {
  const call = vi.fn(async () => ({ kind: 'barrage' }));
  const query = vi.fn(async () => ({ state: barrage ? { barrages: [barrage] } : {} }));
  const subscribe = vi.fn(() => () => undefined);
  render(
    <BpmClientProvider client={{ call, query, subscribe } as unknown as BpmClient}>
      <BarragePanel competitionId="c1" />
    </BpmClientProvider>
  );
  return { call };
};

describe('BarragePanel (docs/adr/0049)', () => {
  it('sans barrage : rien d’affiché', async () => {
    mount(undefined);
    await waitFor(() => expect(screen.queryByTestId('barrage-panel')).toBeNull());
  });

  it('barrage en cours : match listé, score envoyé par recordScore', async () => {
    const { call } = mount(state());
    await screen.findByTestId('barrage-panel');
    const inputs = screen.getAllByRole('spinbutton');
    fireEvent.change(inputs[0], { target: { value: '5' } });
    fireEvent.change(inputs[1], { target: { value: '3' } });
    fireEvent.click(screen.getByText('barrage.save'));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('recordScore', {
        competitionId: 'c1',
        matchId: 'm1',
        scoreA: 5,
        scoreB: 3,
      })
    );
  });

  it('affichée comme une poule : grille des ex aequo (lecture seule)', async () => {
    mount(state());
    const grid = await screen.findByTestId('barrage-grid');
    expect(grid.querySelector('.pool-grid')).not.toBeNull();
    expect(grid).toHaveTextContent('A');
    expect(grid).toHaveTextContent('B');
  });

  it('barrage clos : ordre du barrage affiché', async () => {
    mount(state(['b', 'a']));
    const result = await screen.findByTestId('barrage-result');
    expect(result).toHaveTextContent('barrage.closed');
    expect(result.querySelectorAll('li')[0]).toHaveTextContent('B');
    // Barrage clos : pas de relance
    expect(screen.queryByTestId('barrage-relaunch')).toBeNull();
  });

  it('barrage ouvert : « Relancer le barrage » confirmé dans la page, generateBarrage avec replace', async () => {
    const { call } = mount(state());
    fireEvent.click(await screen.findByTestId('barrage-relaunch'));
    expect(call).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('barrage.relaunch_confirm');
    fireEvent.click(screen.getByTestId('barrage-relaunch-confirm'));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('generateBarrage', {
        competitionId: 'c1',
        at: { phase: 'poules', bar: 3 },
        replace: true,
      })
    );
  });
});
