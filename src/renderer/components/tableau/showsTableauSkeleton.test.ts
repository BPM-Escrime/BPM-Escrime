/** Écrans du tableau provisoire (docs/adr/0125 §3) */
import { describe, it, expect } from 'vitest';
import { showsTableauSkeleton } from './showsTableauSkeleton';

const base = {
  currentPhase: 'pools',
  hasDirectElimination: true,
  isTeamEvent: false,
  split: false,
  tableauBuilt: false,
};

describe('showsTableauSkeleton', () => {
  it('pointage, poules et classement seulement', () => {
    const shown = ['checkin', 'poolprep', 'pools', 'ranking', 'tableau', 'results'].filter(p =>
      showsTableauSkeleton({ ...base, currentPhase: p })
    );
    expect(shown).toEqual(['checkin', 'pools', 'ranking']);
  });

  it('jamais : sans élimination, équipes, tableaux séparés, tableau construit', () => {
    for (const patch of [
      { hasDirectElimination: false },
      { isTeamEvent: true },
      { split: true },
      { tableauBuilt: true },
    ]) {
      expect(showsTableauSkeleton({ ...base, ...patch })).toBe(false);
    }
  });
});
