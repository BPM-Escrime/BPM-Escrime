/**
 * BPM - Escrime - Onglet « Formule » des Propriétés, arme « Autre » (ADR-0036, amendée le
 * 2026-11-30) : l'ancienne formule v1 n'est envoyée que si le DT l'a modifiée. Sans changement,
 * rien n'est écrit : la formule enregistrée reste la source (sinon elle serait retirée, ou
 * refusée après le tirage). Onglet sur la formule v2 : PR 3.
 * Licensed under GPL-3.0
 */
import { Weapon, type CompetitionSettings, type CustomFormulaConfig } from '../../../shared/types';
import { deriveSettingsFromFormula } from '../../../shared/utils/customFormulaSettings';

export function customFormulaPatch(
  weapon: Weapon,
  initial: CustomFormulaConfig,
  current: CustomFormulaConfig
): Partial<CompetitionSettings> {
  if (weapon !== Weapon.CUSTOM) return {};
  if (JSON.stringify(initial) === JSON.stringify(current)) return {};
  // Formule personnalisée modifiée : ses réglages priment (#1125)
  return { customFormula: current, ...deriveSettingsFromFormula(current) };
}
