// @vitest-environment jsdom
/**
 * Sélecteur de tour : un tour courant non tiré (SM11, tour 2 après la clôture du tour 1) n'est
 * pas « en cours » ; le dernier tour joué est affiché, le tour 2 reste visible, non sélectionnable.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) =>
      k === 'pools.round_option' ? `Tour ${o?.n}` : k,
  }),
}));

import PoolRoundSelector from './PoolRoundSelector';

describe('PoolRoundSelector', () => {
  it('tour 2 non tiré : tour 1 affiché, tour 2 « non tiré » et inactif', () => {
    render(
      <PoolRoundSelector
        currentPoolRound={2}
        viewedPoolRound={null}
        onViewRound={() => undefined}
        roundOpen={false}
      />
    );
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    expect(select.value).toBe('1');
    const round2 = screen.getByRole('option', { name: /Tour 2/ }) as HTMLOptionElement;
    expect(round2).toBeDisabled();
    expect(round2.textContent).toContain('pools.round_not_drawn');
    expect(screen.queryByText(/pools\.round_current/)).toBeNull();
  });

  it('tour 2 ouvert : tour 2 « en cours » sélectionné', () => {
    render(
      <PoolRoundSelector
        currentPoolRound={2}
        viewedPoolRound={null}
        onViewRound={() => undefined}
      />
    );
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('2');
    expect(screen.getByRole('option', { name: /Tour 2/ })).not.toBeDisabled();
    expect(screen.getByText(/pools\.round_current/)).toBeInTheDocument();
  });
});
