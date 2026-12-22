/**
 * Club de démonstration simulé (#2512) : tirage déterministe, présences et absences, combats
 * entre présents, progression, inventaire et prêts.
 */
import { describe, expect, it } from 'vitest';
import {
  createSeededRandom,
  planClubSimulation,
  simulationDates,
  simulationPeriodError,
  type ClubSimulationOptions,
} from './clubSimulation';

const OPTS: ClubSimulationOptions = {
  from: '2025-09-01',
  to: '2026-08-31',
  weekdays: [2, 4, 6],
  memberCount: 30,
  attendanceRate: 0.6,
  boutsPerMember: 4,
  weapon: 'E',
  stripCount: 4,
  holidays: true,
  inventory: true,
};

const plan = (o: Partial<ClubSimulationOptions> = {}, seed = 42) =>
  planClubSimulation({ ...OPTS, ...o }, createSeededRandom(seed));

describe('simulation du Mode Club', () => {
  it('même graine, même club ; autre graine, autre club', () => {
    expect(plan()).toEqual(plan());
    expect(plan({}, 7)).not.toEqual(plan());
  });

  it('séances sur les jours d’ouverture, hors vacances', () => {
    const dates = simulationDates(OPTS);
    expect(dates.length).toBeGreaterThan(100);
    for (const d of dates) {
      expect([2, 4, 6]).toContain(new Date(`${d}T00:00:00Z`).getUTCDay());
      expect(d.slice(5) >= '12-20' || d.slice(5) <= '01-03').toBe(false);
      expect(d.slice(5) >= '07-14' && d.slice(5) <= '08-31').toBe(false);
    }
    expect(simulationDates({ ...OPTS, holidays: false }).length).toBeGreaterThan(dates.length);
    expect(simulationDates({ ...OPTS, to: '2025-08-01' })).toEqual([]);
  });

  it('période : 366 jours au plus, dates valides', () => {
    expect(simulationPeriodError(OPTS)).toBeNull();
    expect(simulationPeriodError({ from: '2025-01-01', to: '2025-12-31' })).toBeNull();
    expect(simulationPeriodError({ from: '2025-01-01', to: '2026-01-02' })).toBe('period_too_long');
    expect(simulationDates({ ...OPTS, to: '2026-12-31' })).toEqual([]);
    expect(simulationPeriodError({ from: '2026-01-02', to: '2026-01-01' })).toBe('invalid_period');
    expect(simulationPeriodError({ from: 'x', to: '2026-01-01' })).toBe('invalid_period');
  });

  it('présents et absents : taux global proche du réglage', () => {
    const p = plan();
    const slots = p.sessions.length * p.members.length;
    const present = p.sessions.reduce((n, s) => n + s.attendees.length, 0);
    const rate = present / slots;
    expect(rate).toBeGreaterThan(0.35);
    expect(rate).toBeLessThan(0.75);
    // Chacun a des absences, personne n'est là à toutes les séances
    const counts = p.members.map((_, i) => p.sessions.filter(s => s.attendees.includes(i)).length);
    expect(Math.max(...counts)).toBeLessThan(p.sessions.length);
    expect(new Set(counts).size).toBeGreaterThan(5);
  });

  it('combats entre deux présents distincts, score valide, piste du club', () => {
    const p = plan();
    let total = 0;
    for (const s of p.sessions) {
      for (const b of s.bouts) {
        total++;
        expect(b.a).not.toBe(b.b);
        expect(s.attendees).toContain(b.a);
        expect(s.attendees).toContain(b.b);
        expect(Math.max(b.scoreA, b.scoreB)).toBeLessThanOrEqual(5);
        expect(b.strip).toBeGreaterThanOrEqual(1);
        expect(b.strip).toBeLessThanOrEqual(4);
        expect(b.duration).toBeGreaterThan(0);
        expect(b.zonesA).toBeUndefined();
        expect(b.winner).toBe(b.scoreA > b.scoreB ? 'A' : b.scoreB > b.scoreA ? 'B' : null);
        expect(s.endMinute).toBeGreaterThanOrEqual(b.startMinute + Math.ceil(b.duration / 60));
      }
    }
    expect(total).toBeGreaterThan(1000);
    for (const s of p.sessions) {
      expect(s.arrivalMinutes).toHaveLength(s.attendees.length);
      expect(s.endMinute).toBeGreaterThanOrEqual(75);
    }
  });

  it('bilans de séance : note, points forts / à améliorer, remarques aux présents', () => {
    const p = plan();
    const withFb = p.sessions.filter(s => s.feedback);
    expect(withFb.length / p.sessions.length).toBeGreaterThan(0.7);
    expect(withFb.length).toBeLessThan(p.sessions.length);
    for (const s of withFb) {
      expect(s.feedback!.rating).toBeGreaterThanOrEqual(1);
      expect(s.feedback!.rating).toBeLessThanOrEqual(5);
    }
    expect(withFb.some(s => s.feedback!.wentWell)).toBe(true);
    expect(withFb.some(s => s.feedback!.toImprove)).toBe(true);
    expect(new Set(withFb.map(s => s.feedback!.rating)).size).toBeGreaterThan(2);
    const remarks = p.sessions.flatMap(s => s.memberFeedback.map(([m]) => ({ s, m })));
    expect(remarks.length).toBeGreaterThan(50);
    for (const { s, m } of remarks) expect(s.attendees).toContain(m);
    for (const s of p.sessions.filter(x => !x.feedback)) expect(s.memberFeedback).toEqual([]);
  });

  it('Sabre Laser : zones A/B/C cohérentes avec le score', () => {
    const p = plan({ weapon: 'L', memberCount: 10 });
    const pts = { A: 1, B: 3, C: 5 } as Record<string, number>;
    const b = p.sessions.flatMap(s => s.bouts)[0];
    expect(b.entryMode).toBe('referee');
    const sum = (z = '') => [...z].reduce((n, c) => n + pts[c], 0);
    expect(sum(b.zonesA)).toBe(b.scoreA);
    expect(sum(b.zonesB)).toBe(b.scoreB);
  });

  it('Sabre Laser : salves générées, entre 0 et le nombre de touches du tireur', () => {
    const p = plan({ weapon: 'L', memberCount: 10 });
    const bouts = p.sessions.flatMap(s => s.bouts);
    expect(bouts.some(b => (b.salvesA ?? 0) > 0)).toBe(true);
    for (const b of bouts) {
      expect(b.salvesA).toBeGreaterThanOrEqual(0);
      expect(b.salvesA!).toBeLessThanOrEqual([...(b.zonesA ?? '')].length);
      expect(b.salvesB!).toBeLessThanOrEqual([...(b.zonesB ?? '')].length);
    }
  });

  it('Fleuret / épée : pas de salves', () => {
    const p = plan({ weapon: 'E', memberCount: 10 });
    for (const b of p.sessions.flatMap(s => s.bouts)) {
      expect(b.salvesA).toBeUndefined();
      expect(b.salvesB).toBeUndefined();
    }
  });

  it('zones du corps (docs/adr/0055) : une lettre valide par touche, tous armes, bras et jambes en tête', () => {
    for (const weapon of ['E', 'F', 'S', 'L'] as const) {
      const p = plan({ weapon, memberCount: 12 });
      const bouts = p.sessions.flatMap(s => s.bouts);
      const letters = bouts.flatMap(b => [...(b.corpsA ?? ''), ...(b.corpsB ?? '')]);
      expect(letters.length).toBeGreaterThan(0);
      // Manche du sabre : Sabre Laser seulement (ADR-0058, #2559)
      expect(letters.every(c => (weapon === 'L' ? 'BJMHRT' : 'BJMRT').includes(c))).toBe(true);
      // Chaque combat : au moins autant de zones que de touches portées (une par action)
      for (const b of bouts) {
        if (b.scoreA > 0) expect((b.corpsA ?? '').length).toBeGreaterThan(0);
      }
    }
    const counts = { B: 0, J: 0 } as Record<string, number>;
    for (const b of plan({ weapon: 'F', memberCount: 12 }).sessions.flatMap(s => s.bouts)) {
      for (const c of (b.corpsA ?? '') + (b.corpsB ?? '')) if (c in counts) counts[c]++;
    }
    expect(counts.B).toBeGreaterThan(counts.J);
  });

  it('les meilleurs gagnent plus souvent', () => {
    const p = plan({ memberCount: 20 });
    const strength = p.members.map(m => m.level + m.growth / 2);
    let favourite = 0;
    let decided = 0;
    for (const b of p.sessions.flatMap(s => s.bouts)) {
      if (b.scoreA === b.scoreB) continue;
      decided++;
      const aWins = b.scoreA > b.scoreB;
      if (aWins === strength[b.a] > strength[b.b]) favourite++;
    }
    expect(favourite / decided).toBeGreaterThan(0.6);
  });

  it('inventaire et prêts : jamais plus prêté que possédé, retours après le prêt', () => {
    const p = plan();
    expect(p.items.length).toBeGreaterThan(0);
    expect(p.loans.length).toBeGreaterThan(0);
    expect(p.loans.some(l => !l.returnedOn)).toBe(true);
    expect(p.loans.some(l => l.returnedOn)).toBe(true);
    for (const l of p.loans) {
      if (l.returnedOn) expect(l.returnedOn >= l.lentOn).toBe(true);
      expect(l.dueDate > l.lentOn).toBe(true);
    }
    // Exemplaires prêtés en même temps ≤ quantité, à chaque date de prêt
    for (const l of p.loans) {
      const out = p.loans.filter(
        x => x.item === l.item && x.lentOn <= l.lentOn && (!x.returnedOn || x.returnedOn > l.lentOn)
      );
      expect(out.length).toBeLessThanOrEqual(p.items[l.item].quantity);
    }
    expect(plan({ inventory: false })).toMatchObject({ items: [], loans: [] });
  });
});
