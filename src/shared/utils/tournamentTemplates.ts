/**
 * BPM - Escrime - Modèles de formule
 * Formule par défaut et modèles de formule personnalisés
 * Licensed under GPL-3.0
 */

import { CustomFormulaConfig } from '../types';
import { keyValueStore } from '../services/keyValueStore';
import { createDefaultCustomFormula } from '../domain/formula/defaultCustomFormula';

// ============================================================================
// Custom Formula Template Management (Formule à la carte)
// ============================================================================

const FORMULA_STORAGE_KEY = 'bellepoule-formula-templates';

export interface FormulaTemplateEntry {
  name: string;
  formula: CustomFormulaConfig;
  savedAt: string;
}

export { createDefaultCustomFormula };

export function getCustomFormulaTemplates(): FormulaTemplateEntry[] {
  try {
    const stored = keyValueStore().getItem(FORMULA_STORAGE_KEY);
    if (stored) return JSON.parse(stored);
  } catch {
    // ignore
  }
  return [];
}

export function saveCustomFormulaTemplate(name: string, formula: CustomFormulaConfig): boolean {
  try {
    const templates = getCustomFormulaTemplates();
    const existing = templates.findIndex(t => t.name === name);
    const entry: FormulaTemplateEntry = { name, formula, savedAt: new Date().toISOString() };
    if (existing >= 0) templates[existing] = entry;
    else templates.push(entry);
    keyValueStore().setItem(FORMULA_STORAGE_KEY, JSON.stringify(templates));
    return true;
  } catch {
    return false;
  }
}

export function deleteCustomFormulaTemplate(name: string): boolean {
  try {
    const templates = getCustomFormulaTemplates().filter(t => t.name !== name);
    keyValueStore().setItem(FORMULA_STORAGE_KEY, JSON.stringify(templates));
    return true;
  } catch {
    return false;
  }
}

export function exportFormulaAsJSON(formula: CustomFormulaConfig): string {
  return JSON.stringify(formula, null, 2);
}

export function importFormulaFromJSON(json: string): CustomFormulaConfig | null {
  try {
    const parsed = JSON.parse(json) as CustomFormulaConfig;
    if (parsed.version !== 1 || !Array.isArray(parsed.phases)) return null;
    return parsed;
  } catch {
    return null;
  }
}
