/**
 * BPM - Escrime - Squelette du tableau préparé pendant les poules (#1966, docs/adr/0126)
 * createTableauSkeleton / deleteTableauSkeleton : seule la demande du DT et la taille sont
 * écrites ; l'estimation et les cases sont recalculées à chaque lecture de l'état.
 * Journal : TableauSkeletonCreated, TableauSkeletonDeleted.
 * Licensed under GPL-3.0
 */
import { FencerStatus, type Competition } from '../../../shared/types';
import { isWithdrawnStatus } from '../../../shared/domain/fencers/fencerStatus';
import { formulaOf, isWavesRound } from '../../../shared/domain/formula/formulaV2';
import { isPoolRoundFinished, poolWavesOf } from '../../../shared/domain/pools/waves';
import {
  estimateFromRounds,
  skeletonView,
  type QualifiedEstimate,
  type TableauSkeletonView,
} from '../../../shared/domain/tableau/tableauSkeleton';
import { calculateTableSize } from '../../../shared/domain/tableau/tableSeeding';
import { CommandError, type CommandContext } from './context';
import { getCompetitionOrThrow } from './competitions';
import { EVENT, recordEvents } from './eventLog';
import { splitCriteria } from './groupTableaux';
import { readSession } from './sessionView';
import { emitSession, effectiveSettings, tableauRankingCut, writeSession } from './sport';

type Session = Record<string, unknown>;

const PRESENT = new Set<string>([
  FencerStatus.CHECKED_IN,
  FencerStatus.QUALIFIED,
  FencerStatus.ELIMINATED,
]);

/** Phases de la formule, anciens réglages compris (ADR-0036 « Lecture ») */
function phasesOf(comp: Competition) {
  const { weapon, category, settings } = comp;
  return formulaOf({ weapon, category, settings }).phases;
}

/** Formats sans squelette dans ce lot (docs/adr/0126 §3) */
function assertSkeletonSupported(comp: Competition, session: Session): void {
  const phases = phasesOf(comp);
  // `groupTableaux: {}` est écrit par generatePools pour toute épreuve : seuls comptent les groupes
  const grouped =
    !!splitCriteria(comp) ||
    Object.keys((session.groupTableaux ?? {}) as object).length > 0 ||
    phases.some(p => p.kind === 'split');
  const direct = phases.some(p => {
    const q = p as { entries?: unknown[]; target?: number };
    return !!q.entries?.length || q.target !== undefined;
  });
  // Vainqueurs de poule : l’effectif dépend du nombre de poules, inconnu au pointage
  const winners =
    effectiveSettings(comp).poolWinnersOnly ||
    phases.some(p => p.kind === 'pool' && p.qualification.mode === 'pool_winner');
  if (comp.isTeamEvent || grouped || direct || winners) {
    throw new CommandError(
      'unsupported_format',
      'Pas de tableau provisoire pour ce format d’épreuve'
    );
  }
}

function estimateOf(ctx: CommandContext, comp: Competition, session: Session): QualifiedEstimate {
  const fencers = ctx.db.getFencersByCompetition(comp.id);
  const present = fencers.filter(f => PRESENT.has(f.status) || isWithdrawnStatus(f.status));
  const phases = phasesOf(comp);
  const tableauAt = phases.findIndex(p => p.kind === 'tableau');
  const rules = phases
    .slice(0, tableauAt < 0 ? phases.length : tableauAt)
    .flatMap(p =>
      p.kind === 'pool' ? [p.qualification.mode === 'all' ? undefined : p.qualification] : []
    );
  const eff = effectiveSettings(comp);
  const pools = Array.isArray(session.pools) ? (session.pools as never[]) : [];
  const round = Number(session.currentPoolRound ?? 1) || 1;
  const closed =
    session.skipPoolPhase === true ||
    (round >= eff.poolRounds &&
      isPoolRoundFinished(
        pools,
        poolWavesOf(session as Parameters<typeof poolWavesOf>[0]),
        isWavesRound(comp.settings, round)
      ));
  return estimateFromRounds({
    checkedIn: present.length,
    withdrawn: present.filter(f => isWithdrawnStatus(f.status)).length,
    rules,
    realCount: closed
      ? tableauRankingCut(comp, session, null, undefined, fencers).ranking.length
      : undefined,
  });
}

/** Squelette servi avec l'état : null sans demande, ou dès que le tableau est construit */
export function tableauSkeletonOf(
  ctx: CommandContext,
  comp: Competition,
  session: Session
): TableauSkeletonView | null {
  const stored = session.tableauSkeleton as { size?: number } | null | undefined;
  const built = Array.isArray(session.tableauMatches) && session.tableauMatches.length > 0;
  if (!stored?.size || built || comp.isTeamEvent) return null;
  return skeletonView(estimateOf(ctx, comp, session), stored.size);
}

export function createTableauSkeleton(ctx: CommandContext, input: { competitionId: string }) {
  const comp = getCompetitionOrThrow(ctx, input.competitionId);
  const session = readSession(ctx, comp.id);
  assertSkeletonSupported(comp, session);
  if (!effectiveSettings(comp).hasDirectElimination) {
    throw new CommandError('invalid_settings', 'Épreuve sans élimination directe');
  }
  if (Array.isArray(session.tableauMatches) && session.tableauMatches.length > 0) {
    throw new CommandError('bracket_exists', 'Tableau déjà construit');
  }
  const estimate = estimateOf(ctx, comp, session);
  if (estimate.expected < 1) {
    throw new CommandError('invalid_settings', 'Aucun tireur pointé');
  }
  const size = calculateTableSize(Math.max(estimate.expected, 2));
  ctx.db.transaction(() => {
    writeSession(ctx, comp.id, { tableauSkeleton: { size } });
    recordEvents(ctx, comp.id, [{ type: EVENT.tableauSkeletonCreated, payload: { size } }]);
  });
  emitSession(ctx, comp.id);
  return { size };
}

export function deleteTableauSkeleton(ctx: CommandContext, input: { competitionId: string }) {
  const comp = getCompetitionOrThrow(ctx, input.competitionId);
  const deleted = !!readSession(ctx, comp.id).tableauSkeleton;
  if (!deleted) return { deleted };
  ctx.db.transaction(() => {
    writeSession(ctx, comp.id, { tableauSkeleton: null });
    recordEvents(ctx, comp.id, [{ type: EVENT.tableauSkeletonDeleted, payload: {} }]);
  });
  emitSession(ctx, comp.id);
  return { deleted };
}
