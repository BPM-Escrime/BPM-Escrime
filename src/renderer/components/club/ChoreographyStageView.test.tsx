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

  it('dimensions et côté du public écrits ; terme inconnu translucide même avec une place', () => {
    const position = { xCm: 0, yCm: 0, facingDeg: 0 };
    const staged = {
      ...doc,
      stage: { widthCm: 1000, depthCm: 400, audience: 'back' as const },
      sequences: [
        setMove(doc.sequences[0], 0, { ...emptyMove(1), footwork: 'Pas maison', position }),
      ],
    };
    const { container } = render(<ChoreographyStageView doc={staged} />);
    fireEvent.change(screen.getByLabelText('choreo.stage_time'), { target: { value: '500' } });
    const rect = container.querySelector('rect')!;
    expect([rect.getAttribute('width'), rect.getAttribute('height')]).toEqual(['1000', '400']);
    // Fond = haut de l'écran
    const side = container.querySelector('line')!;
    expect([side.getAttribute('y1'), side.getAttribute('y2')]).toEqual(['-200', '-200']);
    expect(container.querySelector('g[opacity="0.4"]')).toBeTruthy();
  });

  it('rien sans combattant', () => {
    const { container } = render(<ChoreographyStageView doc={emptyChoreography('t')} />);
    expect(container.innerHTML).toBe('');
  });
});
