/**
 * Consolante dans la formule (docs/adr/0078, « Contrôles ») : forme, tableau arrêté et tableau
 * qui le suit, « toutes les places », tour de poules juste avant
 */
import { describe, expect, it } from 'vitest';
import type { FormulaPhaseV2, SplitPhase, TableauPhase } from './formulaV2';
import { branchPlateIssues, plateIssue } from './tableauSettingIssues';

const pool = (id: string) => ({ kind: 'pool', id }) as unknown as FormulaPhaseV2;
const tableau = (id: string, extra: Partial<TableauPhase> = {}): TableauPhase =>
  ({
    kind: 'tableau',
    id,
    maxScore: 15,
    timerSeconds: 180,
    thirdPlace: false,
    allPlaces: false,
    ...extra,
  }) as TableauPhase;

describe('plateIssue (ADR-0078)', () => {
  it('sans réglage, ou réglage admis : aucune remarque', () => {
    const t = tableau('t', { plate: { entrants: 'pool', thirdPlace: true } });
    expect(plateIssue([pool('p'), tableau('t0')], tableau('t0'), false)).toBeNull();
    expect(plateIssue([pool('p'), t], t, false)).toBeNull();
  });

  it('forme invalide', () => {
    const t = tableau('t', { plate: { entrants: 'x', thirdPlace: false } as never });
    expect(plateIssue([pool('p'), t], t, false)).toMatch(/entrants/);
  });

  it('refusée sur un tableau arrêté', () => {
    const t = tableau('t', { stopAt: 8, plate: { entrants: 'pool', thirdPlace: false } });
    expect(plateIssue([pool('p'), t], t, false)).toMatch(/tableau arrêté/);
  });

  it('refusée sur le tableau qui suit un tableau arrêté', () => {
    const t = tableau('t2', { plate: { entrants: 'firstRound', thirdPlace: false } });
    const phases = [pool('p'), tableau('t1', { stopAt: 8 }), t];
    expect(plateIssue(phases, t, false)).toMatch(/suit un tableau arrêté/);
  });

  it('perdants du premier tour : refusée avec « toutes les places »', () => {
    for (const entrants of ['firstRound', 'both'] as const) {
      const t = tableau('t', { allPlaces: true, plate: { entrants, thirdPlace: false } });
      expect(plateIssue([pool('p'), t], t, false)).toMatch(/toutes les places/);
    }
    const t = tableau('t', { allPlaces: true, plate: { entrants: 'pool', thirdPlace: false } });
    expect(plateIssue([pool('p'), t], t, false)).toBeNull();
  });

  it('éliminés des poules : un tour de poules juste avant ; début de branche : jugé avec la scission (branchPlateIssues)', () => {
    for (const entrants of ['pool', 'both'] as const) {
      const t = tableau('t', { plate: { entrants, thirdPlace: false } });
      expect(plateIssue([t], t, false)).toMatch(/tour de poules juste avant/);
      expect(plateIssue([t], t, true)).toBeNull();
    }
    const t = tableau('t', { plate: { entrants: 'firstRound', thirdPlace: false } });
    expect(plateIssue([t], t, false)).toBeNull();
  });
});

describe('branchPlateIssues (ADR-0078) : phases avant la scission comprises', () => {
  const split = (plate: TableauPhase['plate']): SplitPhase =>
    ({
      kind: 'split',
      id: 's',
      criterion: 'gender',
      branches: [
        { label: 'Dames', phases: [tableau('tf', { plate })] },
        { label: 'Hommes', phases: [tableau('tm')] },
      ],
    }) as unknown as SplitPhase;

  it('scission juste après un tour de poules : admise', () => {
    const s = split({ entrants: 'both', thirdPlace: false });
    expect(branchPlateIssues([pool('p'), s], s)).toEqual([]);
  });

  it('scission après un tableau arrêté : éliminés des poules et tableau qui suit refusés', () => {
    const s = split({ entrants: 'pool', thirdPlace: false });
    const issues = branchPlateIssues([pool('p'), tableau('t0', { stopAt: 8 }), s], s);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatch(/^branche « Dames » : tableau : consolante/);
    const first = split({ entrants: 'firstRound', thirdPlace: false });
    expect(branchPlateIssues([pool('p'), tableau('t0', { stopAt: 8 }), first], first)[0]).toMatch(
      /suit un tableau arrêté/
    );
  });

  it('remarque déjà donnée par la branche seule : pas répétée', () => {
    const s = split({ entrants: 'x', thirdPlace: false } as never);
    expect(branchPlateIssues([pool('p'), s], s)).toEqual([]);
    expect(
      plateIssue(
        s.branches[0].phases as TableauPhase[],
        s.branches[0].phases[0] as TableauPhase,
        true
      )
    ).toMatch(/entrants/);
  });
});
