// @vitest-environment jsdom
/** Armes et couleurs d'un combattant (docs/adr/0123 § « Apparence ») */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addFighter, emptyChoreography } from '../../../shared/domain/choreography';
import { ChoreographyLookFields } from './ChoreographyLookFields';

vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const doc = addFighter(emptyChoreography('t'));

describe('apparence d’un combattant', () => {
  afterEach(cleanup);

  it('choisit l’arme et les couleurs ; le retour au défaut efface le champ', () => {
    const onChange = vi.fn();
    const fighter = { ...doc.fighters[0], look: { suit: '#112233' } };
    render(<ChoreographyLookFields doc={doc} fighter={fighter} name="A" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('A · choreo.weapon_left'), {
      target: { value: 'dagger' },
    });
    expect(onChange).toHaveBeenLastCalledWith({ weapons: { right: 'saber', left: 'dagger' } });
    fireEvent.change(screen.getByLabelText('A · choreo.look_blade_right'), {
      target: { value: '#ff0000' },
    });
    expect(onChange).toHaveBeenLastCalledWith({
      look: { suit: '#112233', bladeRight: '#ff0000' },
    });
    fireEvent.click(screen.getByLabelText('A · choreo.look_glow'));
    expect(onChange).toHaveBeenLastCalledWith({ look: { suit: '#112233', glow: true } });
    fireEvent.click(screen.getByLabelText('A · choreo.look_suit · choreo.look_reset'));
    expect(onChange).toHaveBeenLastCalledWith({ look: undefined });
  });
});
