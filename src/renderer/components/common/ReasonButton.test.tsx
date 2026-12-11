// @vitest-environment jsdom
/**
 * Bouton dont la désactivation est expliquée (#2638) : atteignable au clavier, raison lue par un
 * lecteur d'écran (description) et affichée en infobulle au focus ; clic sans effet.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ReasonButton } from './ReasonButton';
import { Button } from './Button';

const REASON = 'Minimum 4 tireurs pointés';

describe('ReasonButton', () => {
  it('avec une raison : aria-disabled, focusable, décrit par la raison, nom inchangé', () => {
    render(<ReasonButton disabledReason={REASON}>Lancer</ReasonButton>);
    // La raison (masquée) ne fait pas partie du nom
    const btn = screen.getByRole('button', { name: 'Lancer' });
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    // Pas d'attribut disabled : il sortirait le bouton de la tabulation
    expect(btn.hasAttribute('disabled')).toBe(false);
    btn.focus();
    expect(document.activeElement).toBe(btn);
    const description = document.getElementById(btn.getAttribute('aria-describedby')!);
    expect(description?.textContent).toBe(REASON);
    expect(btn.classList.contains('is-reason-disabled')).toBe(true);
  });

  it('avec une raison : le clic ne déclenche rien et ne remonte pas au parent', () => {
    const onClick = vi.fn();
    const onParent = vi.fn();
    render(
      <div onClick={onParent}>
        <ReasonButton disabledReason={REASON} onClick={onClick}>
          Lancer
        </ReasonButton>
      </div>
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).not.toHaveBeenCalled();
    expect(onParent).not.toHaveBeenCalled();
  });

  it('avec une raison : un bouton d’envoi n’envoie pas le formulaire', () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <ReasonButton type="submit" disabledReason={REASON}>
          Créer
        </ReasonButton>
      </form>
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('la raison s’affiche en infobulle au focus clavier, Échap la ferme', async () => {
    vi.useFakeTimers();
    try {
      render(<ReasonButton disabledReason={REASON}>Lancer</ReasonButton>);
      const btn = screen.getByRole('button');
      act(() => {
        fireEvent.focus(btn);
        vi.advanceTimersByTime(400);
      });
      expect(screen.getByRole('tooltip').textContent).toBe(REASON);
      act(() => {
        fireEvent.keyDown(btn, { key: 'Escape' });
      });
      expect(screen.queryByRole('tooltip')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('sans raison : bouton ordinaire, clic transmis, disabled natif conservé', () => {
    const onClick = vi.fn();
    const { rerender } = render(<ReasonButton onClick={onClick}>Lancer</ReasonButton>);
    const btn = screen.getByRole('button');
    expect(btn.hasAttribute('aria-disabled')).toBe(false);
    expect(btn.hasAttribute('aria-describedby')).toBe(false);
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(
      <ReasonButton onClick={onClick} disabled>
        Lancer
      </ReasonButton>
    );
    expect(screen.getByRole('button').hasAttribute('disabled')).toBe(true);
  });

  it('le bouton garde le focus quand il devient inactif (même nœud)', () => {
    function Pager() {
      const [page, setPage] = useState(1);
      return (
        <ReasonButton disabledReason={page === 2 && 'Dernière page'} onClick={() => setPage(2)}>
          Suivant
        </ReasonButton>
      );
    }
    render(<Pager />);
    const btn = screen.getByRole('button');
    btn.focus();
    fireEvent.click(btn);
    expect(screen.getByRole('button')).toBe(btn);
    expect(document.activeElement).toBe(btn);
    expect(btn.getAttribute('aria-disabled')).toBe('true');
  });
});

describe('Button : disabledReason', () => {
  it('raison transmise : classes .btn conservées, aria-disabled', () => {
    render(
      <Button variant="primary" disabledReason={REASON}>
        Lancer
      </Button>
    );
    const btn = screen.getByRole('button', { name: 'Lancer' });
    expect(btn.className).toContain('btn-primary');
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.hasAttribute('disabled')).toBe(false);
  });

  it('action en cours : l’attente prime, bouton désactivé sans raison', () => {
    render(
      <Button loading disabledReason={REASON}>
        Lancer
      </Button>
    );
    const btn = screen.getByRole('button');
    expect(btn.hasAttribute('disabled')).toBe(true);
    expect(btn.getAttribute('aria-busy')).toBe('true');
    expect(btn.hasAttribute('aria-disabled')).toBe(false);
  });
});
