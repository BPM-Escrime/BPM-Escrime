/**
 * Tour Quest de l'écran (ADR-0036, amendée le 2026-11-30, PR 2) : lancé par la brique de la
 * formule, quelle que soit l'arme ; sans brique, pas de Tour Quest, même avec un ancien
 * `questConfig` resté à côté de la formule.
 */
import { describe, expect, it } from 'vitest';
import { Category, Weapon, type Competition } from '../../../shared/types';
import { legacyFormulaOf } from '../../../shared/domain/formula/formulaV2';
import { applyOperationsV2 } from '../../../shared/domain/formula/formulaV2Operations';
import { questStateOf } from './questState';

let n = 0;
const id = () => `x${++n}`;
const questFormula = applyOperationsV2(
  { weapon: Weapon.LASER, category: Category.SENIOR },
  [
    { op: 'removePhase', phase: 'pool-0' },
    { op: 'insertPhase', brick: 'quest', at: 0 },
  ],
  id
);
const comp = (weapon: Weapon, settings: Record<string, unknown>) =>
  ({ weapon, category: Category.SENIOR, settings }) as unknown as Competition;

describe('questStateOf (écran du Tour Quest)', () => {
  it.each([Weapon.LASER, Weapon.EPEE, Weapon.CUSTOM])(
    'brique « quest » : lancé, sans poules préliminaires (%s)',
    weapon => {
      expect(questStateOf(comp(weapon, { formula: questFormula }))).toMatchObject({
        questEnabled: true,
        questNoPool: true,
      });
    }
  );

  it('sans brique : pas de Tour Quest, même avec un ancien questConfig', () => {
    const plain = legacyFormulaOf({
      weapon: Weapon.LASER,
      category: Category.SENIOR,
      settings: {},
    });
    expect(
      questStateOf(
        comp(Weapon.LASER, {
          formula: plain,
          questConfig: { enabled: true, hasPreliminaryPools: false, opponentConstraint: 'none' },
        })
      )
    ).toEqual({ questConfig: undefined, questEnabled: false, questNoPool: false });
  });
});
