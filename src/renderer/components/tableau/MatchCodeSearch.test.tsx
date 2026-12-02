// @vitest-environment jsdom
/**
 * Recherche d'un match par code court (#2476) : Entrée ou loupe, message, Échap, champ vidé et
 * focus rendu à la fermeture de la saisie, raccourci « / »
 */
import '@testing-library/jest-dom';
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import MatchCodeSearch from './MatchCodeSearch';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

const input = () => screen.getByRole('textbox') as HTMLInputElement;

describe('MatchCodeSearch', () => {
  it('Entrée : recherche ; message affiché sous le champ, effacé à la frappe', () => {
    const onSearch = vi.fn(() => 'Aucun match Q9');
    render(<MatchCodeSearch onSearch={onSearch} />);
    fireEvent.change(input(), { target: { value: 'q9' } });
    fireEvent.submit(input().closest('form')!);
    expect(onSearch).toHaveBeenCalledWith('q9');
    expect(screen.getByRole('status')).toHaveTextContent('Aucun match Q9');
    expect(input()).toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(input(), { target: { value: 'q' } });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('loupe : même recherche ; champ vide : rien', () => {
    const onSearch = vi.fn(() => null);
    render(<MatchCodeSearch onSearch={onSearch} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onSearch).not.toHaveBeenCalled();
    fireEvent.change(input(), { target: { value: 'CD1' } });
    fireEvent.click(screen.getByRole('button'));
    expect(onSearch).toHaveBeenCalledWith('CD1');
  });

  it('Échap vide le champ', () => {
    render(<MatchCodeSearch onSearch={() => null} />);
    fireEvent.change(input(), { target: { value: 'Q3' } });
    fireEvent.keyDown(input(), { key: 'Escape' });
    expect(input().value).toBe('');
  });

  it('resetToken qui change : champ vidé et focus rendu', () => {
    const { rerender } = render(<MatchCodeSearch onSearch={() => null} resetToken={0} />);
    fireEvent.change(input(), { target: { value: 'Q3' } });
    input().blur();
    rerender(<MatchCodeSearch onSearch={() => null} resetToken={1} />);
    expect(input().value).toBe('');
    expect(input()).toHaveFocus();
  });

  it('« / » hors d’un champ : focus sur la recherche', () => {
    render(<MatchCodeSearch onSearch={() => null} />);
    fireEvent.keyDown(document.body, { key: '/' });
    expect(input()).toHaveFocus();
  });
});
