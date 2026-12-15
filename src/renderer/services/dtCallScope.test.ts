/**
 * Épreuves suivies par le panneau des appels du DT (docs/adr/0059 §3) : onglets ouverts et
 * épreuves du jour, sans doublon.
 */
import { describe, expect, it } from 'vitest';
import { dtCallCompetitionIds } from './dtCallScope';

describe('épreuves suivies pour les appels du DT', () => {
  it('onglets ouverts et épreuves du jour, triées, sans doublon', () => {
    const now = new Date(2026, 11, 15, 9, 0);
    const competitions = [
      { id: 'today', date: new Date(2026, 11, 15, 8, 0) },
      { id: 'todayIso', date: new Date(2026, 11, 15, 20, 0).toISOString() },
      { id: 'yesterday', date: new Date(2026, 11, 14, 8, 0) },
      { id: 'open', date: new Date(2025, 0, 1) },
      { id: 'bad', date: 'pas une date' },
    ];
    expect(dtCallCompetitionIds(competitions, ['open', 'today'], now)).toEqual([
      'open',
      'today',
      'todayIso',
    ]);
  });
});
