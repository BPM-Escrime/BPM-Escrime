/**
 * Réglage `abandonLast` d'un tour de poules (docs/adr/0083) : contrôles de formule, relais,
 * mode expert, opérations setPhase
 */
import { describe, expect, it } from 'vitest';
import { Weapon } from '../../types';
import type { FormulaV2, PoolRoundPhase, TableauPhase } from './formulaV2';
import { phaseSettings } from './formulaV2';
import { applyOperationsV2, formulaV2Issues } from './formulaV2Operations';
import { operationsBetweenV2 } from './formulaV2Diff';
import { formulaNeedsExpert } from './formulaExpert';
import { teamFormulaIssues } from '../teams/teamMatchRule';
import { startedProgress } from './formulaRemarks';

const pool = (id: string, patch: Partial<PoolRoundPhase> = {}): PoolRoundPhase => ({
  kind: 'pool',
  id,
  sizeMin: 5,
  sizeMax: 7,
  maxScore: 5,
  timerSeconds: 180,
  qualification: { mode: 'all' },
  seeding: 'previous_round',
  boutOrder: 'fie',
  ...patch,
});
const tableau = (id: string, patch: Partial<TableauPhase> = {}): TableauPhase => ({
  kind: 'tableau',
  id,
  maxScore: 15,
  timerSeconds: 540,
  thirdPlace: false,
  allPlaces: false,
  ...patch,
});
const formula = (...phases: FormulaV2['phases']): FormulaV2 => ({
  version: 2,
  phases,
  general: {},
});
const remarks = (
  f: FormulaV2,
  scope: Parameters<typeof formulaV2Issues>[1] = { weapon: Weapon.EPEE }
) => formulaV2Issues(f, scope).filter(r => r.code === 'invalid_abandon_last');

describe('contrôles de formule (docs/adr/0083)', () => {
  it('refusé sur le premier tour de la formule (aucun tireur issu d’une phase antérieure)', () => {
    const out = remarks(formula(pool('a', { abandonLast: true }), tableau('t')));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ phase: 'pool-0' });
    expect(out[0].message).toMatch(/sans phase avant ce tour/);
    // Épreuve fille : sa propre liste de phases, même règle
    expect(
      remarks(formula(pool('a', { abandonLast: true }), tableau('t')), {
        weapon: Weapon.EPEE,
        fromSplit: true,
      })
    ).toHaveLength(1);
  });

  it('admis au 2ᵉ tour et après un tableau arrêté ; false : sans remarque', () => {
    expect(remarks(formula(pool('a'), pool('b', { abandonLast: true }), tableau('t')))).toEqual([]);
    expect(
      remarks(formula(pool('a'), tableau('arr', { stopAt: 8 }), pool('b', { abandonLast: true })))
    ).toEqual([]);
    expect(remarks(formula(pool('a', { abandonLast: false }), tableau('t')))).toEqual([]);
  });

  it('premier tour d’une branche de scission : refusé', () => {
    const mother = formula(pool('a'), {
      kind: 'split',
      id: 's',
      criterion: 'rank',
      branches: [
        {
          label: 'A',
          phases: [pool('b1', { abandonLast: true }), tableau('ta')],
          take: { mode: 'fixed_count', count: 8 },
        },
        { label: 'B', phases: [tableau('tb')] },
      ],
    });
    expect(remarks(mother)).toHaveLength(1);
  });

  it('valeur non booléenne : refusée', () => {
    const f = formula(pool('a'), pool('b', { abandonLast: 'oui' as never }), tableau('t'));
    expect(remarks(f).map(r => r.message)).toEqual(['tour 2 : abandonLast attend un booléen']);
  });

  it('équipes en relais : refusé (team_brick_unsupported)', () => {
    const f = formula(pool('a'), pool('b', { abandonLast: true }), tableau('t'));
    const issues = teamFormulaIssues(f, { weapon: Weapon.EPEE, isTeamEvent: true });
    expect(issues.some(r => r.code === 'team_brick_unsupported' && /abandon/.test(r.message))).toBe(
      true
    );
  });

  it('pas de verrou S6 : posé ou retiré sur un tour commencé, ou clos (classement final recalculé)', () => {
    const stored = formula(pool('a'), pool('b'), tableau('t'));
    const next = formula(pool('a'), pool('b', { abandonLast: true }), tableau('t'));
    for (const progress of [
      startedProgress(['pool', 'pool']),
      startedProgress(['pool', 'pool', 'tableau'], 2),
    ]) {
      expect(formulaV2Issues(next, { weapon: Weapon.EPEE }, progress, stored)).toEqual([]);
      expect(formulaV2Issues(stored, { weapon: Weapon.EPEE }, progress, next)).toEqual([]);
    }
  });

  it('réglage expert', () => {
    expect(formulaNeedsExpert(formula(pool('a'), pool('b'), tableau('t')))).toBe(false);
    expect(
      formulaNeedsExpert(formula(pool('a'), pool('b', { abandonLast: true }), tableau('t')))
    ).toBe(true);
  });

  it('opérations : setPhase abandonLast true, false ou null le retire, valeur refusée, aller-retour', () => {
    let n = 0;
    const newId = () => `x-${++n}`;
    const base = formula(pool('a'), pool('b'), tableau('t'));
    const there = applyOperationsV2(
      { weapon: Weapon.EPEE, settings: { formula: base } } as never,
      [{ op: 'setPhase', phase: 'pool-1', settings: { abandonLast: true } }],
      newId
    );
    expect(phaseSettings(there, { kind: 'pool', round: 1 }).abandonLast).toBe(true);
    expect(operationsBetweenV2(base, there)).toEqual([
      { op: 'setPhase', phase: 'pool-1', settings: { abandonLast: true } },
    ]);
    for (const off of [false, null]) {
      const back = applyOperationsV2(
        { weapon: Weapon.EPEE, settings: { formula: there } } as never,
        [{ op: 'setPhase', phase: 'pool-1', settings: { abandonLast: off } }],
        newId
      );
      expect(back.phases[1]).not.toHaveProperty('abandonLast');
    }
    expect(() =>
      applyOperationsV2(
        { weapon: Weapon.EPEE, settings: { formula: base } } as never,
        [{ op: 'setPhase', phase: 'pool-1', settings: { abandonLast: 'oui' } }],
        newId
      )
    ).toThrow(/abandonLast/);
  });
});
