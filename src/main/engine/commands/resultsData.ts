/**
 * BPM - Escrime - Données de résultats d'une épreuve (export XML, publication), extraites de
 * sport.ts.
 * Licensed under GPL-3.0
 */
import type { Fencer, PoolRanking } from '../../../shared/types';
import { originFinalRanking, splitHistoryOf } from '../../../shared/domain/formula/splitPlan';
import { finalRanking } from '../../../shared/domain/ranking/finalRanking';
import {
  tableauStageEntrantIds,
  tableauStagesOf,
} from '../../../shared/domain/tableau/tableauStage';
import type { CommandContext } from './context';
import { getCompetitionOrThrow } from './competitions';
import { readSession } from './sessionView';
import { tableauSlots } from './groupTableaux';
import { sessionLaterIds } from './directEntries';
import { sessionPoolHistory, sessionPools } from './sport';
import { poolsWithRoles, readRoleBook, refereeIndex, tableauWithRoles } from './refereeAssignments';

/**
 * Données de résultats d'une épreuve (export). Tableaux séparés (docs/adr/0024) : matchs de
 * tous les tableaux, classements finaux des groupes à la suite (ordre des groupes).
 */
export function resultsData(ctx: CommandContext, competitionId: string) {
  const comp = getCompetitionOrThrow(ctx, competitionId);
  const session = readSession(ctx, competitionId);
  const fencers: Fencer[] = ctx.db.getFencersByCompetition(competitionId);
  const slots = [...tableauSlots(comp, session)].sort((a, b) =>
    (a.group ?? '').localeCompare(b.group ?? '')
  );
  // Classement final de l'origine (ADR-0039 ; Q5 d'ADR-0037) : sans les tireurs partis dans
  // une branche, éliminés du tableau arrêté avant ceux des poules ; inchangé sinon
  const origin = originFinalRanking(
    Array.isArray(session.overallRanking) ? (session.overallRanking as PoolRanking[]) : [],
    tableauStagesOf(session.stageHistory),
    splitHistoryOf(session.splitHistory),
    sessionLaterIds(comp, session, fencers)
  );
  const finalResults = slots.flatMap(
    s => s.finalResults as unknown as Array<{ rank: number; fencer: Fencer; eliminatedAt: string }>
  );
  const live = new Map(fencers.map(f => [f.id, f]));
  // Arbitres avec leur rôle enregistré (docs/adr/0083 §8) : XML, publication
  const book = readRoleBook(ctx, competitionId);
  const refs = refereeIndex(ctx, competitionId);
  const tableau = (ms: (typeof slots)[number]['matches']) =>
    tableauWithRoles(book, refs, competitionId, ms);
  return {
    competition: { ...comp, fencers, referees: ctx.db.getRefereesByCompetition(competitionId) },
    pools: poolsWithRoles(book, refs, sessionPools(session)),
    // Tours de poules clos avant le tour courant, le plus ancien en premier (XML, #1957)
    poolHistory: sessionPoolHistory(session).map(round => poolsWithRoles(book, refs, round)),
    // Entrants des tableaux arrêtés clos : qualifiés du tour qui les précède (XML, #1957)
    stageEntrantIds: tableauStageEntrantIds(tableauStagesOf(session.stageHistory)),
    overallRanking: origin.ranking,
    tableauMatches: slots.flatMap(s => tableau(s.matches)),
    // Tableaux de classement (« toutes les places ») : suites du XML (docs/adr/0046)
    consolationBrackets: slots.flatMap(s =>
      s.brackets.map(b => ({ ...b, matches: tableau(b.matches) }))
    ),
    finalResults,
    // Classement final complet, règle unique avec l'écran (docs/adr/0043, F4d) : le tableau, puis
    // les non-qualifiés dans l'ordre des poules ; un exclu au bas sans rang, les autres renumérotés
    finalRanking: finalRanking({
      finalResults,
      poolRanking: origin.ranking,
      stageEliminatedAt: origin.eliminatedAt,
      // Statut courant du tireur (exclusion après le calcul du classement)
      refresh: f => {
        const l = live.get(f.id);
        return l ? { ...f, status: l.status, exclusionReason: l.exclusionReason } : f;
      },
    }),
    fencers,
    // Tireurs passés dans une branche : hors liste d'appel des exports (ADR-0039, #2719)
    splitHistory: splitHistoryOf(session.splitHistory),
    referees: ctx.db.getRefereesByCompetition(competitionId),
  };
}
