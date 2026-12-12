/**
 * Arbitres absents d'un créneau (#2700, docs/adr/0068, RG-A04) : durée du créneau tirée des
 * durées de référence (#1965), même règle pour le moteur et l'écran.
 */
import { describe, expect, it } from 'vitest';
import { absenceCausesForSlot, absentForSlot, slotOfPools } from './refereeSlots';
import { presenceWindows } from './availability';

const MIN = 60_000;
const NOW = Date.UTC(2026, 11, 12, 10, 0);
const iso = (offsetMin: number) => new Date(NOW + offsetMin * MIN).toISOString();
const epee = { id: 'c1', weapon: 'E', gender: 'M', category: 'SENIOR', poolMaxScore: 5 };

describe('absentForSlot', () => {
  it('sans fenêtre : personne d’absent', () => {
    expect(absentForSlot({}, epee, { matches: 21, kind: 'pool' }, NOW).size).toBe(0);
  });

  it('départ avant la fin d’une poule de 7, pas avant celle d’un match', () => {
    const byRef = { r1: presenceWindows(null, iso(30)) };
    expect([...absentForSlot(byRef, epee, { matches: 21, kind: 'pool' }, NOW)]).toEqual(['r1']);
    expect(absentForSlot(byRef, epee, { matches: 1, kind: 'tableau' }, NOW).size).toBe(0);
  });

  it('pas encore arrivé : absent même pour un match', () => {
    const byRef = { r1: presenceWindows(iso(5), null) };
    expect([...absentForSlot(byRef, epee, { matches: 1, kind: 'tableau' }, NOW)]).toEqual(['r1']);
  });

  it('durées de référence du poste : un créneau plus long écarte un départ plus lointain', () => {
    const byRef = { r1: presenceWindows(null, iso(200)) };
    expect(absentForSlot(byRef, epee, { matches: 21, kind: 'pool' }, NOW).size).toBe(0);
    const slow = {
      settings: [{ key: { weapon: 'E', phase: 'pool' as const, maxScore: 5 }, medianMs: 12 * MIN }],
      history: [],
      changeoverMs: MIN,
    };
    expect(absentForSlot(byRef, epee, { matches: 21, kind: 'pool' }, NOW, slow as never).size).toBe(
      1
    );
  });
});

describe('absenceCausesForSlot (docs/adr/0071 §4)', () => {
  const fencing = (from: number, to: number) => ({
    start: iso(from),
    end: iso(to),
    reason: 'fencing',
  });
  it('écarté par sa poule seule : fencing ; par sa présence aussi : presence', () => {
    const byRef = {
      tire: [fencing(-20, 90)],
      tireEtArrive: [...presenceWindows(iso(5), null), fencing(-20, 90)],
      arrive: presenceWindows(iso(5), null),
      libre: [],
    };
    const causes = absenceCausesForSlot(byRef, epee, { matches: 1, kind: 'tableau' }, NOW);
    expect(Object.fromEntries(causes)).toEqual({
      tire: 'fencing',
      tireEtArrive: 'presence',
      arrive: 'presence',
    });
  });
});

describe('slotOfPools', () => {
  it('la plus grande des poules à affecter ; sans poule, un match de tableau', () => {
    expect(slotOfPools([6, 21, 15])).toEqual({ matches: 21, kind: 'pool' });
    expect(slotOfPools([])).toEqual({ matches: 1, kind: 'tableau' });
    expect(slotOfPools([0])).toEqual({ matches: 1, kind: 'tableau' });
  });
});
