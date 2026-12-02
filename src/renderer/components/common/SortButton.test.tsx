// @vitest-environment jsdom
/**
 * En-tête triable (#2471, RGAA 7.1 / 5.7) : bouton au clavier, aria-sort sur l'en-tête.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SortButton, sortAria } from './SortButton';

describe('SortButton', () => {
  it('aria-sort : sens de la colonne triée, absent sinon', () => {
    expect(sortAria(true, true)).toBe('ascending');
    expect(sortAria(true, false)).toBe('descending');
    expect(sortAria(false, true)).toBeUndefined();
  });

  it('bouton nommé par le libellé, flèche décorative', () => {
    const onClick = vi.fn();
    render(
      <table>
        <thead>
          <tr>
            <th scope="col" aria-sort={sortAria(true, true)}>
              <SortButton active asc onClick={onClick}>
                Nom
              </SortButton>
            </th>
          </tr>
        </thead>
      </table>
    );
    const btn = screen.getByRole('button', { name: 'Nom' });
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getByRole('columnheader')).toHaveAttribute('aria-sort', 'ascending');
  });
});
