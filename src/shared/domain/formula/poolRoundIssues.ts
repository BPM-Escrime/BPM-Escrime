/**
 * BPM - Escrime - Réglages d'un tour de poules dans la formule (extraits de formulaV2Operations) :
 * pistes par poule (docs/adr/0074 §1) ; abandon d'un tireur issu d'une phase antérieure classé
 * dernier, `abandonLast` (docs/adr/0083) : valeur booléenne, refusée sur un tour sans phase de
 * combat avant lui (aucun tireur n'y vient d'une phase antérieure de la même liste : premier
 * tour de la formule, d'une branche ou d'une épreuve fille). Le refus en relais est dans
 * `teamFormulaIssues`. Domaine pur.
 * Licensed under GPL-3.0
 */
import type { FormulaPhaseV2, PoolRoundPhase } from './formulaV2';
import { remark, type FormulaRemark } from './formulaRemarks';
import { hasFightBefore } from './poolDistributionIssues';
import { FormulaOperationError } from './formulaOperations';
import { isWavesOrder } from '../pools/waves';
import { MAX_STRIPS_PER_POOL } from '../pools/splitPool';

/** Pistes par poule d'un tour (docs/adr/0074 §1) ; null : réglage valable */
export function stripsPerPoolIssue(p: PoolRoundPhase): string | null {
  const n = p.stripsPerPool;
  if (n === undefined || n === 1) return null;
  if (!Number.isInteger(n) || n < 1 || n > MAX_STRIPS_PER_POOL)
    return `pistes par poule : de 1 à ${MAX_STRIPS_PER_POOL}`;
  if (2 * n > p.sizeMin)
    return `pistes par poule : ${n} pistes demandent des poules de ${2 * n} tireurs au moins`;
  if (isWavesOrder(p.boutOrder))
    return 'pistes par poule : une poule en vagues reste sur une piste';
  return null;
}

/** `setPhase` : `true` posé, `false` ou `null` retiré (clé absente), autre valeur refusée */
export function withAbandonLast(
  next: PoolRoundPhase,
  value: unknown,
  where: string
): PoolRoundPhase {
  if (value === true) return { ...next, abandonLast: true };
  if (value != null && value !== false)
    throw new FormulaOperationError(`${where} : « abandonLast » attend true, false ou null`);
  const { abandonLast: _a, ...without } = next;
  return without;
}

/** Remarques du réglage `abandonLast` des tours de poules (`pool-<r>`) */
export function abandonLastIssues(phases: readonly FormulaPhaseV2[]): FormulaRemark[] {
  const pools = phases.filter((p): p is PoolRoundPhase => p.kind === 'pool');
  return pools.flatMap((p, r) => {
    if (p.abandonLast === undefined || p.abandonLast === false) return [];
    if (p.abandonLast !== true)
      return [
        remark(
          'invalid_abandon_last',
          `pool-${r}`,
          `tour ${r + 1} : abandonLast attend un booléen`
        ),
      ];
    if (hasFightBefore(phases, p)) return [];
    const message = `tour ${r + 1} : abandon classé dernier refusé sans phase avant ce tour (aucun tireur issu d'une phase antérieure)`;
    return [remark('invalid_abandon_last', `pool-${r}`, message)];
  });
}
