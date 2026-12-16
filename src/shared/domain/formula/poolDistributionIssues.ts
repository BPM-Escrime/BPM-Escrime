/**
 * BPM - Escrime - Répartition d'un tour de poules dans la formule (extrait de
 * formulaV2Operations) : valeurs admises, répartition inconnue, poules de niveau par rang
 * refusées au premier tour (docs/adr/0043, docs/adr/0081). Domaine pur.
 * Licensed under GPL-3.0
 */
import type { FormulaPhaseV2, PoolDistribution, PoolRoundPhase } from './formulaV2';
import { remark, type FormulaRemark } from './formulaRemarks';

export const POOL_DISTRIBUTIONS: readonly PoolDistribution[] = ['serpentine', 'byLevel', 'byRank'];

/** Une phase de combat (poules, Tour Quest, tableau) précède-t-elle `phase` ? */
export function hasFightBefore(phases: readonly FormulaPhaseV2[], phase: FormulaPhaseV2): boolean {
  const before = phases.slice(0, phases.indexOf(phase));
  return before.some(q => q.kind === 'pool' || q.kind === 'quest' || q.kind === 'tableau');
}

/**
 * Remarques de répartition des tours de poules (`pool-<r>`) : valeur inconnue ; « byRank » sur
 * un tour sans phase de combat avant lui, réparti sur l'ordre d'entrée (docs/adr/0081).
 * `inherited` : branche de scission ou épreuve fille, dont l'ordre d'entrée est le rang hérité
 * du classement de la mère (des phases précèdent toujours la scission) ; admis.
 */
export function poolDistributionIssues(
  phases: readonly FormulaPhaseV2[],
  inherited: boolean
): FormulaRemark[] {
  const pools = phases.filter((p): p is PoolRoundPhase => p.kind === 'pool');
  return pools.flatMap((p, r) => {
    if (p.distribution === undefined) return [];
    if (!POOL_DISTRIBUTIONS.includes(p.distribution))
      return [remark('invalid_distribution', `pool-${r}`, `tour ${r + 1} : répartition inconnue`)];
    if (p.distribution !== 'byRank' || inherited || hasFightBefore(phases, p)) return [];
    const message = `tour ${r + 1} : répartition par rang refusée au premier tour (ordre d'entrée)`;
    return [remark('invalid_distribution', `pool-${r}`, message)];
  });
}
