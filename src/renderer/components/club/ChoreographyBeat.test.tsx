// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  addAction,
  addSequence,
  beatDurations,
  emptyChoreography,
  type Choreography,
} from '../../../shared/domain/choreography';
import { ChoreographyBeat } from './ChoreographyBeat';

vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const two = (): Choreography => {
  const doc = addSequence(emptyChoreography('Duel'), 'phrase');
  return { ...doc, sequences: [addAction(addAction({ ...doc.sequences[0], actions: [] }))] };
};
const durations = (doc: Choreography) => doc.sequences[0].actions.map(a => a.durationMs);

describe('battre la mesure', () => {
  it('chaque frappe ferme une action ; les actions non battues gardent leur durée', () => {
    expect(durations(beatDurations(two(), [100, 850.4, 2000]))).toEqual([750, 1150]);
    expect(durations(beatDurations(two(), [0, 500]))).toEqual([500, undefined]);
    expect(durations(beatDurations(two(), [0]))).toEqual([undefined, undefined]);
  });

  it('écran : une frappe pour partir puis une par action écrit les durées', () => {
    const times = [0, 600, 1000];
    const onBeaten = vi.fn();
    render(<ChoreographyBeat doc={two()} onBeaten={onBeaten} now={() => times.shift()!} />);
    fireEvent.click(screen.getByText('choreo.beat'));
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByText('choreo.beat_tap'));
    expect(durations(onBeaten.mock.calls[0][0] as Choreography)).toEqual([600, 400]);
    expect(screen.getByText('choreo.beat')).toBeTruthy();
  });
});
