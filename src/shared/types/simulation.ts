/**
 * BPM - Escrime - Réglages de simulation portés par la formule
 * Licensed under GPL-3.0
 */

/**
 * Réglages de simulation d'une phase portés par la formule de simulation (simulationFormulaOf) :
 * arrêt du tableau (ADR-0037), entrées directes et effectif cible (docs/adr/0048)
 */
export interface SimulationPhaseEntries {
  stopAt?: number;
  entries?: Array<{ from: string; ranks: { from: number; to?: number } }>;
  target?: number;
}
