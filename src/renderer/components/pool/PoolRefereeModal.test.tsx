// @vitest-environment jsdom
/**
 * Tests de composant - PoolRefereeModal (docs/adr/0084 §9) : rôles P, A1, A2 dans l'ordre de
 * sélection, une sélection par piste pour une poule dédoublée.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { Referee } from '../../../shared/types';
vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));
import { PoolRefereeModal } from './PoolRefereeModal';

const ref = (id: string): Referee =>
  ({ id, firstName: 'Prenom', lastName: id, status: 'available' }) as unknown as Referee;
const referees = ['Ra', 'Rb', 'Rc'].map(ref);

const modal = (over: Partial<React.ComponentProps<typeof PoolRefereeModal>> = {}) => {
  const props = {
    poolNumber: 1,
    competitionReferees: referees,
    isLoadingReferees: false,
    selection: [[]] as string[][],
    activeStrip: 0,
    onActiveStripChange: vi.fn(),
    onClose: vi.fn(),
    onClear: vi.fn(),
    onToggle: vi.fn(),
    onConfirm: vi.fn(),
    ...over,
  };
  render(<PoolRefereeModal {...props} />);
  return props;
};

describe('PoolRefereeModal', () => {
  it('affiche le rôle de chaque arbitre choisi : P, A1, A2 dans l’ordre, sans plafond', () => {
    modal({ selection: [['Rb', 'Ra', 'Rc']] });
    expect(screen.getByRole('button', { name: /Rb Prenom/ })).toHaveTextContent('P');
    expect(screen.getByRole('button', { name: /Ra Prenom/ })).toHaveTextContent('A1');
    expect(screen.getByRole('button', { name: /Rc Prenom/ })).toHaveTextContent('A2');
    expect(screen.getByRole('button', { name: /Rc Prenom/ })).not.toHaveAttribute(
      'aria-disabled',
      'true'
    );
    expect(screen.getByRole('button', { name: /Valider \(3\)/ })).toBeInTheDocument();
  });

  it('un clic bascule l’arbitre, « Valider » confirme, « Aucun arbitre » vide', () => {
    const p = modal();
    fireEvent.click(screen.getByRole('button', { name: /Ra Prenom/ }));
    expect(p.onToggle).toHaveBeenCalledWith('Ra');
    fireEvent.click(screen.getByRole('button', { name: /Valider/ }));
    expect(p.onConfirm).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Aucun arbitre/ }));
    expect(p.onClear).toHaveBeenCalled();
  });

  it('poule dédoublée : une piste active à la fois, arbitre d’une autre piste inactif', () => {
    const p = modal({ strips: [3, 4], selection: [['Ra'], ['Rb']], activeStrip: 1 });
    fireEvent.click(screen.getByRole('button', { name: /Piste 3/ }));
    expect(p.onActiveStripChange).toHaveBeenCalledWith(0);
    // « Ra » est sur la piste 3 : un arbitre n'est que sur une piste
    const onOther = screen.getByRole('button', { name: /Ra Prenom/ });
    expect(onOther).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(onOther);
    expect(p.onToggle).not.toHaveBeenCalled();
    // « Rb » est sur la piste active : principal de la piste
    expect(screen.getByRole('button', { name: /Rb Prenom/ })).toHaveTextContent('P');
  });

  it('liste des principaux sans trou : une piste vide est grisée tant que la précédente n’a pas son principal', () => {
    const p = modal({ strips: [3, 4, 5], selection: [['Ra'], [], []], activeStrip: 0 });
    // Piste 4 (rang 1) : la précédente a son principal ; piste 5 (rang 2) : la piste 4 n'en a pas
    expect(screen.getByRole('button', { name: /Piste 4/ })).not.toHaveAttribute(
      'aria-disabled',
      'true'
    );
    const third = screen.getByRole('button', { name: /Piste 5/ });
    expect(third).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(third);
    expect(p.onActiveStripChange).not.toHaveBeenCalled();
  });

  it('retrait sans trou : le dernier arbitre de la piste 3 est grisé tant que la piste 4 a un arbitre', () => {
    const p = modal({ strips: [3, 4], selection: [['Ra'], ['Rb']], activeStrip: 0 });
    const last = screen.getByRole('button', { name: /Ra Prenom/ });
    expect(last).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(last);
    expect(p.onToggle).not.toHaveBeenCalled();
  });
});
