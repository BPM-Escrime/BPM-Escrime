/**
 * BPM - Escrime - Fin d'une épreuve : règle unique (docs/adr/0073)
 * Tour de poules ou tableau réglé, fin de la formule, épreuve terminée. Lue par l'onglet Salle
 * (ADR-0067 §4), l'export des résultats et la phase relue par le moteur (competitionState).
 * Règles pures, sans heure ni hasard.
 * Licensed under GPL-3.0
 */
import type { ProgressPhase } from './competitionProgress';

/** Phase dont tous les matchs sont réglés sans que la suivante soit lancée */
export function isPhaseSettled(
  phase: ProgressPhase,
  entered: number | null,
  total: number | null
): boolean {
  if (phase.kind !== 'pools' && phase.kind !== 'placement') return false;
  return total !== null && total > 0 && entered !== null && entered >= total;
}

/** Tableau entièrement réglé : l'épreuve est terminée pour la salle (plus rien à jouer) */
export function isTableauDone(
  phase: ProgressPhase,
  entered: number | null,
  total: number | null
): boolean {
  return phase.kind === 'tableau' && total !== null && total > 0 && (entered ?? 0) >= total;
}

/** Fin de la formule vue par la salle : tours de poules prévus, et une suite après eux ou non */
export interface FormulaEnd {
  poolRounds: number;
  /** Tableau, quête ou scission après les poules */
  afterPools: boolean;
}

/** Réglages lus pour la fin de la formule : formule v2 si elle est enregistrée, sinon réglages plats */
export interface FormulaEndSettings {
  poolRounds?: number;
  hasDirectElimination?: boolean;
  questEnabled?: boolean;
  formula?: { version?: number; phases?: ReadonlyArray<{ kind: string }> } | null;
}

/** Fin de la formule ; sans réglage : un tour de poules puis un tableau */
export function formulaEndOf(settings: FormulaEndSettings | undefined): FormulaEnd {
  const phases = settings?.formula?.version === 2 ? settings.formula.phases : undefined;
  if (phases && phases.length > 0) {
    return {
      poolRounds: Math.max(1, phases.filter(p => p.kind === 'pool').length),
      afterPools: phases.some(p => p.kind !== 'pool'),
    };
  }
  return {
    poolRounds: Math.max(1, settings?.poolRounds ?? 1),
    afterPools: settings?.hasDirectElimination !== false || settings?.questEnabled === true,
  };
}

type ProgressLike = {
  phase: ProgressPhase;
  matchesEntered: number | null;
  matchesTotal: number | null;
};

/**
 * Dernier tour de poules d'une formule sans suite, entièrement réglé : plus rien à lancer
 * (ADR-0067 §4, amendement du 2026-12-13)
 */
export function isLastPhaseSettled(progress: ProgressLike, end: FormulaEnd | undefined): boolean {
  const { phase } = progress;
  return (
    !!end &&
    !end.afterPools &&
    phase.kind === 'pools' &&
    (phase.round ?? 1) >= end.poolRounds &&
    isPhaseSettled(phase, progress.matchesEntered, progress.matchesTotal)
  );
}

/**
 * Épreuve terminée pour la salle : phase finie, tableau entièrement réglé, ou dernier tour de
 * poules réglé d'une formule sans tableau (ADR-0067 §4, amendement du 2026-12-13)
 */
export function isCompetitionDone(progress: ProgressLike, end?: FormulaEnd): boolean {
  return (
    progress.phase.kind === 'finished' ||
    isTableauDone(progress.phase, progress.matchesEntered, progress.matchesTotal) ||
    isLastPhaseSettled(progress, end)
  );
}

/**
 * Formule sans suite (ni tableau, ni quête, ni scission) terminée : dernier tour de poules réglé,
 * ou phase relue « finie » une fois ce tour réglé (ADR-0073). Le classement final est alors celui
 * des poules.
 */
export function isPoolsOnlyFormulaDone(progress: ProgressLike, end: FormulaEnd): boolean {
  return !end.afterPools && isCompetitionDone(progress, end);
}
