/**
 * Fin d'une épreuve : règle unique (docs/adr/0073), lue par l'onglet Salle (ADR-0067 §4),
 * l'export des résultats et la phase relue par le moteur
 */
import { describe, expect, it } from 'vitest';
import {
  formulaEndOf,
  isCompetitionDone,
  isLastPhaseSettled,
  isPhaseSettled,
  isPoolsOnlyFormulaDone,
  isTableauDone,
} from './competitionEnd';

describe('fin d’une épreuve (docs/adr/0073)', () => {
  it('phase réglée : poules et barrages ; le tableau réglé termine l’épreuve', () => {
    expect(isPhaseSettled({ kind: 'placement' }, 3, 3)).toBe(true);
    expect(isPhaseSettled({ kind: 'tableau' }, 15, 15)).toBe(false);
    expect(isPhaseSettled({ kind: 'pools' }, null, null)).toBe(false);
    expect(isTableauDone({ kind: 'tableau' }, 15, 15)).toBe(true);
    expect(isTableauDone({ kind: 'tableau' }, 14, 15)).toBe(false);
  });

  it('épreuve terminée : phase finie ou tableau entièrement réglé', () => {
    const p = (phase: object, matchesEntered: number | null, matchesTotal: number | null) =>
      ({ phase, matchesEntered, matchesTotal }) as Parameters<typeof isCompetitionDone>[0];
    expect(isCompetitionDone(p({ kind: 'finished' }, null, null))).toBe(true);
    expect(isCompetitionDone(p({ kind: 'tableau', size: 2 }, 2, 2))).toBe(true);
    expect(isCompetitionDone(p({ kind: 'tableau', size: 2 }, 1, 2))).toBe(false);
    expect(isCompetitionDone(p({ kind: 'pools', round: 1 }, 21, 21))).toBe(false);
  });

  it('formule sans tableau : dernier tour de poules réglé = épreuve terminée (amendement du 2026-12-13)', () => {
    const p = (phase: object, matchesEntered: number | null, matchesTotal: number | null) =>
      ({ phase, matchesEntered, matchesTotal }) as Parameters<typeof isCompetitionDone>[0];
    const end = { poolRounds: 2, afterPools: false };
    expect(isCompetitionDone(p({ kind: 'pools', round: 2 }, 25, 25), end)).toBe(true);
    // Tour 2 pas fini, tour 1 réglé (le tour 2 suit), formule avec tableau : pas terminée
    expect(isCompetitionDone(p({ kind: 'pools', round: 2 }, 24, 25), end)).toBe(false);
    expect(isCompetitionDone(p({ kind: 'pools', round: 1 }, 25, 25), end)).toBe(false);
    expect(
      isCompetitionDone(p({ kind: 'pools', round: 2 }, 25, 25), { ...end, afterPools: true })
    ).toBe(false);
    // Barrages : la suite reste à décider à l'écran
    expect(isLastPhaseSettled(p({ kind: 'placement' }, 3, 3), end)).toBe(false);
  });

  it('fin de la formule : formule v2 prioritaire, sinon réglages plats', () => {
    expect(formulaEndOf(undefined)).toEqual({ poolRounds: 1, afterPools: true });
    expect(formulaEndOf({ poolRounds: 2, hasDirectElimination: false })).toEqual({
      poolRounds: 2,
      afterPools: false,
    });
    expect(
      formulaEndOf({ poolRounds: 1, hasDirectElimination: false, questEnabled: true })
    ).toEqual({ poolRounds: 1, afterPools: true });
    const v2 = (...kinds: string[]) => ({ version: 2, phases: kinds.map(kind => ({ kind })) });
    expect(formulaEndOf({ hasDirectElimination: true, formula: v2('pool', 'pool') })).toEqual({
      poolRounds: 2,
      afterPools: false,
    });
    expect(formulaEndOf({ formula: v2('pool', 'split') }).afterPools).toBe(true);
    expect(formulaEndOf({ formula: v2('pool', 'tableau') }).afterPools).toBe(true);
  });

  it('formule sans suite terminée : dernier tour réglé ou phase relue « finie »', () => {
    const p = (phase: object, matchesEntered: number | null, matchesTotal: number | null) =>
      ({ phase, matchesEntered, matchesTotal }) as Parameters<typeof isPoolsOnlyFormulaDone>[0];
    const end = { poolRounds: 2, afterPools: false };
    expect(isPoolsOnlyFormulaDone(p({ kind: 'pools', round: 2 }, 25, 25), end)).toBe(true);
    expect(isPoolsOnlyFormulaDone(p({ kind: 'finished' }, null, null), end)).toBe(true);
    expect(isPoolsOnlyFormulaDone(p({ kind: 'pools', round: 2 }, 24, 25), end)).toBe(false);
    // Formule avec tableau : jamais par cette règle, même terminée
    expect(
      isPoolsOnlyFormulaDone(p({ kind: 'finished' }, null, null), { ...end, afterPools: true })
    ).toBe(false);
  });
});
