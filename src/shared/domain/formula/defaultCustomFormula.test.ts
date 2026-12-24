import { describe, it, expect } from 'vitest';
import { createDefaultCustomFormula } from './defaultCustomFormula';

describe('createDefaultCustomFormula', () => {
  it('identifiants de phase fixes et distincts, objet neuf à chaque appel', () => {
    const f = createDefaultCustomFormula();
    expect(f.phases.map(p => p.id)).toEqual(['bpm-phase-1', 'bpm-phase-2', 'bpm-phase-3']);
    expect(createDefaultCustomFormula()).toEqual(f);
    expect(createDefaultCustomFormula()).not.toBe(f);
  });
});
