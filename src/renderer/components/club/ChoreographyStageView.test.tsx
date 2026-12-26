// @vitest-environment jsdom
/** Vue de dessus (docs/adr/0123, lot 2) */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  addAction,
  addFighter,
  addSequence,
  emptyChoreography,
  emptyMove,
  setMove,
} from '../../../shared/domain/choreography';
import { ChoreographyStageView } from './ChoreographyStageView';

vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const base = addSequence(addFighter(addFighter(emptyChoreography('t'))), 'phrase');
const doc = {
  ...base,
  sequences: [
    setMove(addAction(base.sequences[0]), 0, { ...emptyMove(1), footwork: 'Pas de côté maison' }),
  ],
};

describe('ChoreographyStageView', () => {
  it('dessine la scène, dit l’origine des poses et garde le libellé sans geste', () => {
    const { container } = render(<ChoreographyStageView doc={doc} />);
    fireEvent.change(screen.getByLabelText('choreo.stage_time'), { target: { value: '500' } });
    expect(screen.getByRole('img', { name: 'choreo.stage_title' })).toBeTruthy();
    expect(screen.getByText(/choreo\.origin_unknown/).textContent).toContain('Pas de côté maison');
    expect(screen.getByText(/choreo\.origin_deduced/)).toBeTruthy();
    expect(container.querySelector('g[opacity="0.4"]')).toBeTruthy();
    expect(container.querySelectorAll('polyline[stroke-dasharray]')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'choreo.stage_play' })).toBeTruthy();
  });

  it('rien sans combattant', () => {
    const { container } = render(<ChoreographyStageView doc={emptyChoreography('t')} />);
    expect(container.innerHTML).toBe('');
  });
});
