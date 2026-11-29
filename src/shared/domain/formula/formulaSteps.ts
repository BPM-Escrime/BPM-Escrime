/**
 * BPM - Escrime - Déroulé de l'épreuve dérivé de la formule v2 (#2013 étape D, ADR-0037)
 * Étapes dans l'ordre : appel, poules (suite de tours consécutifs), Tour Quest, tableau (arrêté
 * à N ou non), scission (compétitions filles, ADR-0039), résultats. L'écran en déduit sa navigation ; une épreuve sans formule enregistrée
 * obtient la même suite depuis ses réglages (formulaOf). Domaine pur.
 * Licensed under GPL-3.0
 */

import { isCoupledSplit, type FormulaV2, type TableauPhase } from './formulaV2';

export type FormulaStep =
  | { kind: 'checkin' }
  | { kind: 'pools'; rounds: number }
  | { kind: 'quest'; hasPreliminaryPools: boolean }
  | { kind: 'tableau'; stopAt?: number }
  /** Scission (ADR-0039) : les branches deviennent des compétitions filles, pas d'onglet */
  | { kind: 'split' }
  | { kind: 'results' };

export function formulaSteps(f: FormulaV2): FormulaStep[] {
  const steps: FormulaStep[] = [{ kind: 'checkin' }];
  for (const p of f.phases) {
    const last = steps[steps.length - 1];
    if (p.kind === 'pool') {
      if (last.kind === 'pools') last.rounds += 1;
      else steps.push({ kind: 'pools', rounds: 1 });
    } else if (p.kind === 'quest') {
      steps.push({ kind: 'quest', hasPreliminaryPools: p.config.hasPreliminaryPools });
    } else if (p.kind === 'tableau') {
      steps.push({ kind: 'tableau', ...(p.stopAt ? { stopAt: p.stopAt } : {}) });
    } else if (p.kind === 'split') {
      // Compétition couplée : les branches restent et jouent un tableau dans l'épreuve
      // (tableaux séparés, ADR-0024) ; sinon, compétitions filles, pas d'onglet
      steps.push(isCoupledSplit(p) ? { kind: 'tableau' } : { kind: 'split' });
    }
  }
  steps.push({ kind: 'results' });
  return steps;
}

/** Épreuve sans tour de poules ni Tour Quest : le tableau part du classement d'entrée */
export const startsWithTableau = (f: FormulaV2): boolean =>
  !f.phases.some(p => p.kind === 'pool' || p.kind === 'quest') &&
  f.phases.some(p => p.kind === 'tableau');

/** Tableaux de la formule (hors branches d'une scission), dans l'ordre */
export const tableauxOf = (f: FormulaV2): TableauPhase[] =>
  f.phases.filter((p): p is TableauPhase => p.kind === 'tableau');

/**
 * Tableau arrêté à N tireurs et suivi d'au moins un tour de poules (ADR-0037, D2), d'une
 * scission (ADR-0039) ou d'un tableau (tableau préliminaire, ADR-0048) ; sinon null. Un `stopAt`
 * sans phase après le tableau est sans effet : le tableau va jusqu'à la finale. `closed` :
 * tableaux arrêtés déjà clos ; rend le suivant (le premier par défaut).
 */
export function stoppedTableauOf(f: FormulaV2, closed = 0): TableauPhase | null {
  return stoppedTableaux(f)[closed] ?? null;
}

/** Tableaux arrêtés suivis d'une phase (tour de poules, scission ou tableau), dans l'ordre */
function stoppedTableaux(f: FormulaV2): TableauPhase[] {
  return f.phases.filter(
    (p, i): p is TableauPhase =>
      p.kind === 'tableau' &&
      !!p.stopAt &&
      f.phases
        .slice(i + 1)
        .some(q => q.kind === 'pool' || q.kind === 'split' || q.kind === 'tableau')
  );
}

/**
 * Tableau à tirer après `closed` tableaux arrêtés clos (ADR-0048 : un tableau peut suivre un
 * tableau arrêté) ; undefined : la formule n'en prévoit plus
 */
export function nextTableauOf(f: FormulaV2, closed: number): TableauPhase | undefined {
  return tableauxOf(f)[closed];
}

/**
 * Partie de la formule en cours quand un tableau est arrêté (ADR-0037, D2 ; ADR-0048) : avant la
 * clôture du tableau arrêté suivant, les tours de poules qui le précèdent puis ce tableau ; après
 * le dernier, tous les tours, et le tableau final s'il y en a un (tableau qui suit un tableau
 * arrêté, ADR-0048) ; sinon pas de tableau (les restants finissent par les tours qui suivent, ou
 * passent dans les compétitions filles d'une scission, ADR-0039). null : formule sans tableau
 * arrêté, réglages habituels.
 */
export function formulaSegment(
  f: FormulaV2,
  closedTableauStages: number
): { poolRounds: number; hasDirectElimination: boolean; stopAt?: number } | null {
  const stopped = stoppedTableaux(f);
  if (stopped.length === 0) return null;
  const pools = (list: FormulaV2['phases']) => list.filter(p => p.kind === 'pool').length;
  const tableau = stopped[closedTableauStages];
  if (tableau) {
    const at = f.phases.indexOf(tableau);
    return {
      poolRounds: pools(f.phases.slice(0, at)),
      hasDirectElimination: true,
      stopAt: tableau.stopAt,
    };
  }
  const last = f.phases.indexOf(stopped[stopped.length - 1]);
  return {
    poolRounds: pools(f.phases),
    hasDirectElimination: f.phases.slice(last + 1).some(p => p.kind === 'tableau'),
  };
}
