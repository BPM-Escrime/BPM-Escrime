// @vitest-environment jsdom
/**
 * Départage du jury dans Résultats (docs/adr/0127 § 12) : boutons d'ordre, commande du contrat.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import ArtisticTieBreak from './ArtisticTieBreak';

const run = vi.fn(async () => null);
const perf = (performanceId: string, status = 'validated') => ({
  performanceId,
  title: performanceId.toUpperCase(),
  status,
});
const tied = (id: string) => ({ id, rank: 1, final: 20, juryRequired: true });
const show = (ranking: object[], performances: object[]) =>
  render(
    <ArtisticTieBreak
      competitionId="c1"
      ranking={ranking as never}
      performances={performances as never}
      run={run as never}
    />
  );
const order = () => screen.getAllByRole('listitem').map(li => li.textContent);
const save = () => screen.getByRole('button', { name: 'artistic.tie_save' });

describe('ArtisticTieBreak', () => {
  beforeEach(() => run.mockClear());

  it('sans ex aequo : rien', () => {
    const { container } = show([{ id: 'a', rank: 1, final: 20, juryRequired: false }], [perf('a')]);
    expect(container).toBeEmptyDOMElement();
  });

  it('monter et descendre règlent l’ordre, puis la commande l’envoie', () => {
    show(
      [tied('a'), tied('b'), tied('c')],
      ['a', 'b', 'c'].map(id => perf(id))
    );
    expect(screen.getByRole('button', { name: 'artistic.tie_up A' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'artistic.tie_down C' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'artistic.tie_up C' }));
    fireEvent.click(screen.getByRole('button', { name: 'artistic.tie_down A' }));
    expect(order()).toEqual(['C', 'A', 'B']);
    fireEvent.click(save());
    expect(run).toHaveBeenCalledWith('decideArtisticTie', {
      competitionId: 'c1',
      performanceIds: ['c', 'a', 'b'],
      authorityId: 'dt',
    });
  });

  it.each(['deliberating', 'published'])('prestation %s : aucun bouton, la raison est dite', s => {
    show([tied('a'), tied('b')], [perf('a'), perf('b', s)]);
    expect(screen.getByText('artistic.tie_wait')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('groupe déjà tranché : ordre corrigeable, rien à enregistrer sans changement', () => {
    show(
      [
        { id: 'b', rank: 1, final: 20, juryRequired: false },
        { id: 'a', rank: 2, final: 20, juryRequired: false, tieReason: 'jury' },
      ],
      [perf('a'), perf('b')]
    );
    expect(order()).toEqual(['B', 'A']);
    expect(save()).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'artistic.tie_up A' }));
    expect(save()).toBeEnabled();
  });
});
