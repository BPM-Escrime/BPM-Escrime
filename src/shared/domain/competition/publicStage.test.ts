/** Avancement public d'une épreuve (#2499) */
import { describe, it, expect } from 'vitest';
import { publicStage } from './publicStage';

describe('publicStage', () => {
  it('en attente, poules, tableau, terminée', () => {
    expect(publicStage({ pools: 0, tableau: [], results: 0 })).toBe('waiting');
    expect(publicStage({ pools: 2, tableau: [], results: 0 })).toBe('pools');
    expect(publicStage({ pools: 2, tableau: [{ finished: false }], results: 4 })).toBe('tableau');
    expect(publicStage({ pools: 2, tableau: [{ finished: true }], results: 0 })).toBe('tableau');
    expect(publicStage({ pools: 2, tableau: [{ finished: true }], results: 4 })).toBe('finished');
    expect(publicStage({ pools: 3, tableau: [], results: 9 })).toBe('finished');
  });
});
