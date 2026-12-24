import { describe, expect, it } from 'vitest';
import { checkInStatus, competitionSelected, removalOutcome } from './dayAttendance';

describe('arbitres de la journée (#2497, docs/adr/0112)', () => {
  it('sans liste : toutes les épreuves ; avec liste : celles-là seulement', () => {
    expect(competitionSelected({}, 'a')).toBe(true);
    expect(competitionSelected({ competitionIds: null }, 'a')).toBe(true);
    expect(competitionSelected({ competitionIds: ['b'] }, 'a')).toBe(false);
    expect(competitionSelected({ competitionIds: ['a', 'b'] }, 'a')).toBe(true);
    expect(competitionSelected({ competitionIds: [] }, 'a')).toBe(false);
  });

  it('pointage non géré par la journée : rien à reporter', () => {
    expect(checkInStatus(null)).toBeNull();
    expect(checkInStatus(undefined)).toBeNull();
    expect(checkInStatus(true)).toBe('available');
    expect(checkInStatus(false)).toBe('unavailable');
  });

  it('épreuve retirée : refus si affectation en cours, fiche gardée si historique', () => {
    expect(removalOutcome({ active: true, history: true })).toBe('refuse');
    expect(removalOutcome({ active: false, history: true })).toBe('keep');
    expect(removalOutcome({ active: false, history: false })).toBe('delete');
  });
});
