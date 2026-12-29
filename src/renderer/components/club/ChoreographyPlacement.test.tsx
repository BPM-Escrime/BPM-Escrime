// @vitest-environment jsdom
/** Saisie des figurants placés et du décor (docs/adr/0123) */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyChoreography } from '../../../shared/domain/choreography';
import { AssistantPlacement, DecorFields } from './ChoreographyPlacement';

vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

afterEach(cleanup);

const assistant = { firstName: 'Ana', lastName: '', license: '', role: '' };
const at = { xCm: 10, yCm: 20, facingDeg: 270 };
const piece = { label: 'Trône', xCm: 0, yCm: 0, widthCm: 100, depthCm: 100 };
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('figurant', () => {
  it('cocher le place au centre, décocher le retire du plateau', () => {
    const onChange = vi.fn();
    const { rerender } = render(<AssistantPlacement assistant={assistant} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('choreo.extra_placed'));
    expect(onChange).toHaveBeenLastCalledWith({ position: { xCm: 0, yCm: 0, facingDeg: 270 } });
    rerender(<AssistantPlacement assistant={{ ...assistant, position: at }} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('choreo.extra_placed'));
    expect(onChange).toHaveBeenLastCalledWith({ position: undefined });
  });

  it('une saisie en cours ou hors bornes n’est pas retenue', () => {
    const onChange = vi.fn();
    render(<AssistantPlacement assistant={{ ...assistant, position: at }} onChange={onChange} />);
    type('choreo.stage_x', '');
    type('choreo.stage_x', '10001');
    expect(onChange).not.toHaveBeenCalled();
    type('choreo.stage_x', '-150');
    expect(onChange).toHaveBeenLastCalledWith({ position: { ...at, xCm: -150 } });
  });
});

describe('décor', () => {
  const doc = emptyChoreography('t');

  it('ajouter, modifier, puis retirer le dernier efface le champ', () => {
    const onChange = vi.fn();
    const { rerender } = render(<DecorFields doc={doc} onChange={onChange} />);
    fireEvent.click(screen.getByText('choreo.add_decor'));
    expect(onChange).toHaveBeenLastCalledWith({ ...doc, decor: [{ ...piece, label: '' }] });
    const set = { ...doc, decor: [piece] };
    rerender(<DecorFields doc={set} onChange={onChange} />);
    type('choreo.stage_width', '250');
    expect(onChange).toHaveBeenLastCalledWith({ ...doc, decor: [{ ...piece, widthCm: 250 }] });
    fireEvent.click(screen.getByLabelText('actions.delete Trône'));
    expect(onChange.mock.lastCall![0]).not.toHaveProperty('decor');
  });

  it('30 éléments au plus', () => {
    const full = { ...doc, decor: Array.from({ length: 30 }, () => piece) };
    render(<DecorFields doc={full} onChange={vi.fn()} />);
    expect(screen.getByText('choreo.add_decor').closest('button')!.disabled).toBe(true);
  });
});
