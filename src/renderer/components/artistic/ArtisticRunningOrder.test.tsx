// @vitest-environment jsdom
/**
 * Onglet « Ordres de passage » (docs/adr/0127 § 5) : monter, descendre, tirage, par le contrat.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import ArtisticRunningOrder from './ArtisticRunningOrder';

const run = vi.fn(async () => null);
const perf = (performanceId: string, order: number, status = 'planned') => ({
  performanceId,
  title: performanceId.toUpperCase(),
  order,
  status,
});
const view = (performances: object[]) => (
  <ArtisticRunningOrder
    competitionId="c1"
    performances={performances as never}
    names={() => null}
    run={run as never}
  />
);
const list = [perf('a', 1), perf('b', 2, 'called'), perf('c', 3), perf('d', 4)];
const rows = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map(r => `${r.children[0].textContent}${r.children[1].textContent}`);
const button = (name: string) => screen.getByRole('button', { name: `artistic.${name}` });

describe('ArtisticRunningOrder', () => {
  beforeEach(() => run.mockClear());

  it('monter et descendre passent par-dessus la prestation appelée, qui garde son numéro', () => {
    render(view(list));
    expect(button('order_save')).toBeDisabled();
    expect(button('tie_up A')).toBeDisabled();
    expect(button('tie_down D')).toBeDisabled();
    fireEvent.click(button('tie_down A'));
    fireEvent.click(button('tie_up D'));
    expect(rows()).toEqual(['1C', '2B', '3D', '4A']);
    fireEvent.click(button('order_save'));
    expect(run).toHaveBeenCalledWith('setArtisticRunningOrder', {
      competitionId: 'c1',
      performanceIds: ['c', 'd', 'a'],
    });
  });

  it('une prestation appelée n’a pas de bouton', () => {
    render(view(list));
    expect(screen.queryByRole('button', { name: /B$/ })).toBeNull();
  });

  it('tirage demandé au moteur, sans ordre choisi par l’écran', () => {
    render(view(list));
    fireEvent.click(button('order_draw'));
    expect(run).toHaveBeenCalledWith('drawArtisticRunningOrder', { competitionId: 'c1' });
  });

  it('moins de deux prestations prévues : rien à tirer', () => {
    render(view([perf('a', 1), perf('b', 2, 'finished')]));
    expect(button('order_draw')).toBeDisabled();
  });

  it('ordre relu du moteur : le brouillon repart de lui', () => {
    const { rerender } = render(view(list));
    fireEvent.click(button('tie_down A'));
    rerender(view([perf('d', 1), perf('b', 2, 'called'), perf('a', 3), perf('c', 4)]));
    expect(rows()).toEqual(['1D', '2B', '3A', '4C']);
    expect(button('order_save')).toBeDisabled();
  });

  it('deux programmes : ordre des deux, ou du programme choisi (ADR-0127 § 6)', () => {
    const two = (id: string, order: number, free: number, freeStatus = 'planned') => ({
      ...perf(id, order, freeStatus === 'planned' ? 'planned' : 'called'),
      passages: [
        { program: 'technique', order, rank: order, status: 'planned' },
        { program: 'free', order: free, rank: free, status: freeStatus },
      ],
    });
    render(view([two('a', 1, 3), two('b', 2, 2, 'called'), two('c', 3, 1)]));
    expect(rows()).toEqual(['1A', '2B', '3C']);
    fireEvent.change(screen.getByLabelText('artistic.program'), { target: { value: 'free' } });
    expect(rows()).toEqual(['1C', '2B', '3A']);
    expect(screen.queryByRole('button', { name: /B$/ })).toBeNull();
    fireEvent.click(button('tie_down C'));
    fireEvent.click(button('order_save'));
    expect(run).toHaveBeenLastCalledWith('setArtisticRunningOrder', {
      competitionId: 'c1',
      program: 'free',
      performanceIds: ['a', 'c'],
    });
    fireEvent.click(button('order_draw'));
    expect(run).toHaveBeenLastCalledWith('drawArtisticRunningOrder', {
      competitionId: 'c1',
      program: 'free',
    });
  });

  it('un seul programme : aucun choix de programme', () => {
    render(view(list));
    expect(screen.queryByLabelText('artistic.program')).toBeNull();
  });
});
