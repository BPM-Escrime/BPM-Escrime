// @vitest-environment jsdom
/**
 * Tests de composant - TableauRefereeModal (docs/adr/0084 §9) : un choix de rôle par arbitre
 * (P, A, V), le premier choisi est principal.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));
import TableauRefereeModal from './TableauRefereeModal';

const info = (id: string) => ({
  id,
  firstName: 'Prenom',
  lastName: id,
  club: 'C',
  status: 'available',
});
const all = ['Ra', 'Rb', 'Rc'].map(info);

const open = (
  current: Array<{ id: string; firstName: string; lastName: string; role?: 'P' | 'A' | 'V' }> = []
) => {
  const onAssign = vi.fn();
  render(
    <TableauRefereeModal
      currentReferees={current}
      referees={all}
      onAssign={onAssign}
      onClose={vi.fn()}
    />
  );
  return onAssign;
};

describe('TableauRefereeModal', () => {
  it('le premier arbitre choisi est P, les suivants A ; rôles envoyés dans l’ordre, sans plafond', () => {
    const onAssign = open();
    fireEvent.click(screen.getByRole('button', { name: /Ra Prenom/ }));
    fireEvent.click(screen.getByRole('button', { name: /Rb Prenom/ }));
    fireEvent.click(screen.getByRole('button', { name: /Rc Prenom/ }));
    fireEvent.click(screen.getByRole('button', { name: /Valider \(3\)/ }));
    expect(onAssign).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'Ra', role: 'P' }),
      expect.objectContaining({ id: 'Rb', role: 'A' }),
      expect.objectContaining({ id: 'Rc', role: 'A' }),
    ]);
  });

  it('un choix de rôle par arbitre : vidéo (V) pour le troisième', () => {
    const onAssign = open();
    fireEvent.click(screen.getByRole('button', { name: /Ra Prenom/ }));
    fireEvent.click(screen.getByRole('button', { name: /Rb Prenom/ }));
    fireEvent.change(screen.getByLabelText('Rôle de Rb Prenom'), { target: { value: 'V' } });
    fireEvent.click(screen.getByRole('button', { name: /Valider \(2\)/ }));
    expect(onAssign).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'Ra', role: 'P' }),
      expect.objectContaining({ id: 'Rb', role: 'V' }),
    ]);
  });

  it('reprend les rôles existants ; deux principaux : validation refusée', () => {
    const onAssign = open([
      { id: 'Ra', firstName: 'Prenom', lastName: 'Ra', role: 'P' },
      { id: 'Rb', firstName: 'Prenom', lastName: 'Rb', role: 'V' },
    ]);
    expect(screen.getByLabelText('Rôle de Rb Prenom')).toHaveValue('V');
    fireEvent.change(screen.getByLabelText('Rôle de Rb Prenom'), { target: { value: 'P' } });
    const validate = screen.getByRole('button', { name: /Valider \(2\)/ });
    expect(validate).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(validate);
    expect(onAssign).not.toHaveBeenCalled();
  });
});
