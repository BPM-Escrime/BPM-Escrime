/**
 * BPM - Escrime - Entrées directes lues par l'écran (docs/adr/0048) : contexte (tours joués,
 * tableaux arrêtés clos, rang d'entrée figé), entrées du tableau à tirer, entrées directes
 * classées avec la phase qu'elles ont atteinte. Mêmes fonctions que le moteur.
 * Licensed under GPL-3.0
 */
import { useMemo } from 'react';
import type { Fencer, Pool, PoolRanking } from '../../../shared/types';
import type { FormulaV2 } from '../../../shared/domain/formula/formulaV2';
import type { TableauStageRecord } from '../../../shared/domain/tableau/tableauStage';
import {
  directEntrantsAfterStages,
  entryContextOf,
  hasDirectEntries,
  isEntryTableau,
  tableauEntriesOf,
} from '../../../shared/domain/formula/directEntries';
import { abandonLastPlacements } from '../../../shared/domain/ranking/abandonLast';

export function useDirectEntries(input: {
  formula: FormulaV2 | undefined;
  fencers: Fencer[];
  entryOrder: string[] | undefined;
  pools: Pool[];
  poolHistory: Pool[][];
  stageHistory: TableauStageRecord[];
  overallRanking: PoolRanking[];
  isLaserSabre: boolean;
}) {
  const { formula, fencers, entryOrder, pools, poolHistory, stageHistory, overallRanking } = input;
  const { isLaserSabre } = input;
  const stages = stageHistory.length;
  const entryTableau = isEntryTableau(formula, stages);
  const ctx = useMemo(
    () =>
      formula && (hasDirectEntries(formula) || entryTableau)
        ? entryContextOf({
            formula,
            fencers,
            entryOrder,
            rounds: pools.length > 0 ? [...poolHistory, pools] : poolHistory,
            stages: stageHistory,
            isLaserSabre,
          })
        : null,
    [formula, entryTableau, fencers, entryOrder, pools, poolHistory, stageHistory, isLaserSabre]
  );
  const tableauEntries = useMemo(
    () =>
      ctx
        ? tableauEntriesOf({
            formula,
            closedStages: stages,
            ctx,
            overallRanking,
            stages: stageHistory,
          })
        : undefined,
    [ctx, formula, stages, overallRanking, stageHistory]
  );
  const laterIds = useMemo(
    () => (ctx ? directEntrantsAfterStages(formula, stages, ctx) : new Set<string>()),
    [ctx, formula, stages]
  );
  // Abandon d'un tireur issu d'une phase antérieure classé dernier (docs/adr/0083), comme le moteur
  const abandonLast = useMemo(
    () =>
      abandonLastPlacements({
        formula,
        rounds: pools.length > 0 ? [...poolHistory, pools] : poolHistory,
        stages: stageHistory,
        fencers,
      }),
    [formula, pools, poolHistory, stageHistory, fencers]
  );
  return { stages, entryTableau, tableauEntries, laterIds, abandonLast };
}
