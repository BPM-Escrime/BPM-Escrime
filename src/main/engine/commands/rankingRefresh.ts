/**
 * BPM - Escrime - Classement général recalculé quand le classement de clôture d'un tour change
 * dans la formule (#2737, suite de #2735, ADR-0036) : sans lui, l'écran, l'entrée au tableau et
 * le classement final gardaient l'ancien ordre jusqu'au prochain score. Le verrou S6 refuse ce
 * changement une fois le tour clos, le tableau tiré ou la scission faite (ADR-0041).
 * Licensed under GPL-3.0
 */
import type { Competition, CompetitionSettings } from '../../../shared/types';
import type { FormulaV2 } from '../../../shared/domain/formula/formulaV2';
import type { CommandContext } from './context';
import { overallRankingOf } from './overallRanking';
import { readSession } from './sessionView';
import { emitSession, sessionPoolHistory, sessionPools, writeSession } from './sport';

/** Classement de clôture de chaque tour de poules de la formule (« round » : défaut) */
const closingRankings = (f: FormulaV2 | undefined): string[] =>
  (f?.phases ?? []).filter(p => p.kind === 'pool').map(p => p.ranking ?? 'round');

/**
 * Recalcul utile : un classement de clôture a changé et l'une des deux formules en cumule un.
 * Sans cumul, avant comme après (tour ajouté ou retiré), le classement reste celui du dernier tour
 */
function closingRankingChanged(
  before: FormulaV2 | undefined,
  after: FormulaV2 | undefined
): boolean {
  const a = closingRankings(before);
  const b = closingRankings(after);
  if (JSON.stringify(a) === JSON.stringify(b)) return false;
  return [...a, ...b].includes('cumulative');
}

/**
 * Après l'écriture des réglages (même transaction, runCommand) : recalcule `overallRanking` si
 * un classement de clôture a changé et que des poules sont tirées
 */
export function refreshClosingRanking(
  ctx: CommandContext,
  comp: Competition,
  next: CompetitionSettings | undefined
): boolean {
  if (!closingRankingChanged(comp.settings?.formula, next?.formula)) return false;
  const session = readSession(ctx, comp.id);
  const pools = sessionPools(session);
  const history = sessionPoolHistory(session);
  if (pools.length === 0 && history.length === 0) return false;
  writeSession(ctx, comp.id, {
    overallRanking: overallRankingOf({ ...comp, settings: next } as Competition, pools, history),
  });
  emitSession(ctx, comp.id);
  return true;
}
