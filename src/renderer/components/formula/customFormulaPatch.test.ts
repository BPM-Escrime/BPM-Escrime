/**
 * Onglet « Formule » des Propriétés, arme « Autre » (ADR-0036, amendée le 2026-11-30) : la vue v1
 * vient de la formule enregistrée ; rien n'est envoyé sans changement, la v1 modifiée oui.
 */
import { describe, expect, it } from 'vitest';
import { Category, Weapon, type CompetitionSettings } from '../../../shared/types';
import { createDefaultCustomFormula } from '../../../shared/utils/tournamentTemplates';
import {
  customFormulaOf,
  formulaFromCustom,
  legacyCustomView,
} from '../../../shared/domain/formula/formulaV2';
import { customFormulaPatch, questConfigKept } from './customFormulaPatch';

const v1 = { ...createDefaultCustomFormula(), ruleSet: 'modern' as const };
const formula = formulaFromCustom(v1);

describe('legacyCustomView (vues v1 de compatibilité)', () => {
  it('formule enregistrée : vue dérivée d’elle, même si une ancienne clé reste', () => {
    const s: Partial<CompetitionSettings> = {
      formula,
      customFormula: { ...v1, ruleSet: 'laser' },
    };
    expect(legacyCustomView(Weapon.CUSTOM, Category.SENIOR, s)).toEqual(customFormulaOf(formula));
  });
  it('sans formule : ancienne clé, sinon formule par défaut', () => {
    expect(legacyCustomView(Weapon.CUSTOM, Category.SENIOR, { customFormula: v1 })).toBe(v1);
    expect(legacyCustomView(Weapon.CUSTOM, Category.SENIOR, {}).phases.length).toBeGreaterThan(0);
  });
});

describe('customFormulaPatch (Propriétés, arme « Autre »)', () => {
  const view = legacyCustomView(Weapon.CUSTOM, Category.SENIOR, { formula });
  it('sans changement : rien envoyé (formule enregistrée gardée)', () => {
    expect(customFormulaPatch(Weapon.CUSTOM, view, structuredClone(view))).toEqual({});
  });
  it('v1 modifiée : envoyée avec ses réglages dérivés', () => {
    const changed = { ...view, ruleSet: 'laser' as const };
    expect(customFormulaPatch(Weapon.CUSTOM, view, changed)).toMatchObject({
      customFormula: changed,
    });
  });
  it('autre arme : rien', () => {
    expect(customFormulaPatch(Weapon.EPEE, view, { ...view, ruleSet: 'laser' })).toEqual({});
  });
});

describe('questConfigKept (Propriétés, Tour Quest)', () => {
  const off = { enabled: false, hasPreliminaryPools: false, opponentConstraint: 'none' as const };
  const on = { ...off, enabled: true };
  it('absent et désactivé : valeur enregistrée gardée (formule pas retirée)', () => {
    expect(questConfigKept(undefined, off)).toEqual({ questConfig: undefined });
    expect(questConfigKept(off, off)).toEqual({ questConfig: off });
  });
  it('Tour Quest activé ou retiré : valeur de l’onglet', () => {
    expect(questConfigKept(undefined, on)).toEqual({ questConfig: on });
    expect(questConfigKept(on, off)).toEqual({ questConfig: off });
  });
});
