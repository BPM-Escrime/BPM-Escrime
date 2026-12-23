import { describe, expect, it } from 'vitest';
import { isInterruptionMotive, liveInterruption } from './interruption';

const held = { motive: 'material' as const };
const arena = {
  interruption: held,
  interruptionMatchId: 'm1',
  currentMatch: { id: 'm1' },
  status: 'in_progress',
};

describe('interruption d’un combat (docs/adr/0105)', () => {
  it('motifs : matériel et autre, pas médical', () => {
    expect(['material', 'other', 'medical', null].map(isInterruptionMotive)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it('levée quand le combat change ou se termine', () => {
    expect(liveInterruption(arena)).toBe(held);
    expect(liveInterruption({ ...arena, currentMatch: { id: 'm2' } })).toBeNull();
    expect(liveInterruption({ ...arena, currentMatch: null })).toBeNull();
    expect(liveInterruption({ ...arena, status: 'finished' })).toBeNull();
  });
});
