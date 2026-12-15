/**
 * BPM - Escrime - Retrait et réintégration d'un tireur (#1980, docs/adr/0016)
 * withdrawFencer : abandon, forfait, exclusion (carton noir) ; reinstateFencer : annulation.
 * Règle : shared/domain/fencers/withdrawal (planWithdrawal, planReinstatement). Écritures dans
 * la transaction de runCommand : statut, instantané (fencer_abandons), matchs (base et état
 * de session), journal (FencerWithdrawn, FencerReinstated). Épreuve par équipes (docs/adr/0024,
 * §3) : statut et motif seuls, sans instantané ni effet sur les rencontres (remplacement :
 * substituteTeamFencer).
 * Licensed under GPL-3.0
 */
import { overallRankingOf } from './overallRanking';
import {
  FencerStatus,
  MatchStatus,
  type Competition,
  type Fencer,
  type Pool,
} from '../../../shared/types';
import {
  planReinstatement,
  planWithdrawal,
  type WithdrawalMatchSnapshot,
  type WithdrawalPlan,
  type WithdrawalReason,
  type WithdrawalState,
} from '../../../shared/domain/fencers/withdrawal';
import type { PlateTableau } from '../../../shared/domain/tableau/plate';
import {
  deriveFirstRound,
  isBracketComplete,
  propagateWinners,
} from '../../../shared/domain/tableau/tableauTypes';
import { assertPlateEntrantsOpen, plateInput } from './plate';
import { isPoolComplete } from '../../../shared/domain/pools/poolCompletion';
import { CommandError, type CommandContext } from './context';
import { getCompetitionOrThrow } from './competitions';
import type { NewJournalEvent } from '../../../database/repos/eventLogRepo';
import { EVENT, recordEvents } from './eventLog';
import { readSession } from './sessionView';
import {
  PHASE,
  emitSession,
  isLaser,
  persistTableau,
  sessionPoolHistory,
  sessionPools,
  settleBracket,
  tableauCompletedEvent,
  writeSession,
} from './sport';
import {
  allTableauxDone,
  cloneSlot,
  slotOfFencer,
  slotPatch,
  type TableauSlot,
} from './groupTableaux';

export interface WithdrawFencerInput {
  competitionId: string;
  fencerId: string;
  reason: WithdrawalReason;
  blackCard?: boolean;
  matchId?: string;
  dryRun?: boolean;
}

export interface ReinstateFencerInput {
  competitionId: string;
  fencerId: string;
  dryRun?: boolean;
}

type RefusalCode =
  | 'already_withdrawn'
  | 'tableau_complete'
  | 'match_not_ready'
  | 'withdrawal_not_found'
  | 'next_match_played';

const REFUSAL_MESSAGES: Record<RefusalCode, string> = {
  already_withdrawn: 'Tireur déjà retiré : le réintégrer d’abord (reinstateFencer)',
  tableau_complete: 'Tableau terminé : plus de retrait possible',
  match_not_ready:
    'Adversaire du prochain match pas encore connu : retirer quand le match est formé',
  withdrawal_not_found: 'Aucun retrait à annuler pour ce tireur',
  next_match_played: 'Un match qui suit a déjà été joué : réintégration impossible',
};

function refuse(code: RefusalCode): never {
  throw new CommandError(code, REFUSAL_MESSAGES[code]);
}

function fencerOrThrow(ctx: CommandContext, competitionId: string, fencerId: string): Fencer {
  const fencer = ctx.db.getFencersByCompetition(competitionId).find(f => f.id === fencerId);
  if (!fencer) throw new CommandError('fencer_not_found', `Tireur introuvable : ${fencerId}`);
  return fencer;
}

/**
 * État vu par la règle de retrait : poules, et tableau du tireur (tableau unique, ou tableau
 * de son groupe avec des tableaux séparés, docs/adr/0024)
 */
function stateOf(
  comp: Competition,
  session: Record<string, unknown>,
  fencerId: string
): { state: WithdrawalState; slot: TableauSlot } {
  const slot = cloneSlot(slotOfFencer(comp, session, fencerId));
  return {
    state: {
      pools: sessionPools(session),
      tableau: slot.matches,
      consolation: slot.brackets,
      plate: slot.plate,
      isLaserSabre: isLaser(comp),
    },
    slot,
  };
}

/** Matchs de poule modifiés : miroir en base, complétude des poules */
function persistPools(
  ctx: CommandContext,
  before: Pool[],
  after: Pool[],
  matchIds: string[]
): void {
  const ids = new Set(matchIds);
  for (const m of after.flatMap(p => p.matches)) {
    if (ids.has(m.id)) {
      ctx.db.updateMatch(m.id, { scoreA: m.scoreA, scoreB: m.scoreB, status: m.status });
    }
  }
  for (const p of after) {
    const old = before.find(x => x.id === p.id);
    const complete = isPoolComplete(p);
    if (old && complete !== old.isComplete) ctx.db.updatePool({ ...p, isComplete: complete });
  }
}

/**
 * Écrit un retrait déjà planifié (withdrawFencer, recordScore avec statut spécial) :
 * statut et motif, instantané, matchs, état de session ; rend les événements à journaliser.
 * À appeler dans la transaction de la commande.
 */
export function applyWithdrawal(
  ctx: CommandContext,
  comp: Competition,
  session: Record<string, unknown>,
  fencer: Fencer,
  plan: WithdrawalPlan,
  input: { reason: WithdrawalReason; blackCard?: boolean; matchId?: string | null },
  /** Tableau du tireur (docs/adr/0024) */
  slot: Pick<TableauSlot, 'group' | 'atRoot'>,
  /** Instantané fourni par l'appelant (recordScore : état d'avant le score) */
  snapshot: WithdrawalMatchSnapshot[] = plan.snapshot
): { events: NewJournalEvent[]; done: boolean } {
  // Épreuve par équipes (docs/adr/0024, §4) : pas d'instantané, aucun relais touché
  if (!comp.isTeamEvent) {
    ctx.db.saveAbandonSnapshot(fencer.id, comp.id, fencer.status, input.reason, snapshot);
  }
  ctx.db.updateFencer(fencer.id, { status: plan.status, exclusionReason: plan.exclusionReason });
  const events: NewJournalEvent[] = [
    {
      type: EVENT.fencerWithdrawn,
      payload: {
        fencerId: fencer.id,
        reason: input.reason,
        blackCard: input.reason === 'exclusion' && !!input.blackCard,
        matchId: input.matchId ?? plan.forfeitedMatchIds[0] ?? null,
        forfeitedMatchIds: plan.forfeitedMatchIds,
      },
    },
  ];
  let done = false;
  if (plan.phase === 'pools') {
    persistPools(ctx, sessionPools(session), plan.pools, plan.forfeitedMatchIds);
    const overallRanking = overallRankingOf(comp, plan.pools, sessionPoolHistory(session));
    writeSession(ctx, comp.id, { pools: plan.pools, overallRanking });
  } else if (plan.phase === 'tableau' && plan.forfeitedMatchIds.length > 0) {
    const mainChanged = plan.tableau.some(m => plan.forfeitedMatchIds.includes(m.id));
    const plate = propagatedPlate(plan.plate);
    const plateIn = { ...plateInput(ctx, comp, session, slot), current: plate };
    const settled = settleBracket(
      comp,
      session,
      plan.tableau,
      plan.consolation,
      mainChanged,
      slot,
      plateIn
    );
    done = settled.done;
    persistTableau(ctx, comp, plan.tableau);
    const patch = slotPatch(session, slot, {
      tableauMatches: plan.tableau,
      consolationBrackets: settled.brackets,
      ...(plateIn.settings || plate ? { plate: settled.plate } : {}),
      finalResults: settled.finalResults,
    });
    writeSession(ctx, comp.id, {
      ...patch,
      ...(allTableauxDone(comp, session, patch, done) ? { currentPhase: PHASE.results } : {}),
    });
    const decided = [
      ...plan.tableau,
      ...settled.brackets.flatMap(b => b.matches),
      ...(settled.plate?.matches ?? []),
    ].find(m => m.id === plan.forfeitedMatchIds[0]);
    if (decided?.winner) {
      events.push({
        type: EVENT.tableauMatchDecided,
        payload: { matchId: decided.id, winnerId: decided.winner.id },
      });
    }
    if (done) events.push(tableauCompletedEvent(slot.group));
  }
  return { events, done };
}

/** Consolante après un forfait : vainqueur propagé au tour suivant (docs/adr/0078) */
function propagatedPlate(plate: PlateTableau | null): PlateTableau | null {
  if (!plate) return null;
  const matches = plate.matches.map(m => ({ ...m }));
  propagateWinners(matches, plate.size);
  return { ...plate, matches, isComplete: isBracketComplete(matches) };
}

/** Retrait d'un tireur : abandon, forfait, exclusion (carton noir) */
export function withdrawFencer(ctx: CommandContext, input: WithdrawFencerInput) {
  const comp = getCompetitionOrThrow(ctx, input.competitionId);
  const fencer = fencerOrThrow(ctx, comp.id, input.fencerId);
  const session = readSession(ctx, comp.id);
  const { state, slot } = stateOf(comp, session, fencer.id);
  const plan = planWithdrawal(state, {
    fencerId: fencer.id,
    currentStatus: fencer.status,
    reason: input.reason,
    blackCard: input.blackCard,
    now: new Date(),
  });
  if (!plan.ok) refuse(plan.code);
  const report = {
    dryRun: !!input.dryRun,
    fencerId: fencer.id,
    status: plan.status,
    exclusionReason: plan.exclusionReason,
    phase: plan.phase,
    forfeitedMatchIds: plan.forfeitedMatchIds,
  };
  if (input.dryRun) return report;
  ctx.db.transaction(() => {
    const { events } = applyWithdrawal(ctx, comp, session, fencer, plan, input, slot);
    recordEvents(ctx, comp.id, events);
  });
  ctx.emitChange?.({ scope: 'fencers', competitionIds: [comp.id] });
  if (plan.phase !== 'checkin') emitSession(ctx, comp.id);
  return report;
}

/** Réintégration d'un tireur retiré : statut et matchs d'avant le retrait */
export function reinstateFencer(ctx: CommandContext, input: ReinstateFencerInput) {
  const comp = getCompetitionOrThrow(ctx, input.competitionId);
  const fencer = fencerOrThrow(ctx, comp.id, input.fencerId);
  const session = readSession(ctx, comp.id);
  const { state, slot } = stateOf(comp, session, fencer.id);
  const stored = ctx.db.getAbandonSnapshot(fencer.id);
  const snapshot =
    stored && stored.competitionId === comp.id
      ? {
          previousStatus: stored.previousStatus,
          matchSnapshots: stored.matchSnapshots as WithdrawalMatchSnapshot[],
        }
      : null;
  // Pas d'instantané (retrait antérieur au moteur) : tireur retiré remis présent, matchs inchangés
  const fallback =
    !snapshot &&
    fencer.status !== FencerStatus.CHECKED_IN &&
    fencer.status !== FencerStatus.NOT_CHECKED_IN
      ? { previousStatus: FencerStatus.CHECKED_IN, matchSnapshots: [] }
      : null;
  if (
    snapshot &&
    state.tableau.length > 0 &&
    snapshot.matchSnapshots.some(s => s.status !== 'tableau')
  ) {
    throw new CommandError(
      'bracket_exists',
      'Tableau déjà tiré : réintégrer en poules passe par la correction de poule'
    );
  }
  const plan = planReinstatement(state, {
    fencerId: fencer.id,
    snapshot: snapshot ?? fallback,
    now: new Date(),
  });
  if (!plan.ok) refuse(plan.code);
  // Consolante commencée : ses entrants sont figés, le premier tour ne se rouvre pas (docs/adr/0078)
  const firstRound = deriveFirstRound(state.tableau);
  assertPlateEntrantsOpen(
    { ...plateInput(ctx, comp, session, slot), current: state.plate ?? null },
    plan.restoredMatchIds.some(id => state.tableau.some(m => m.id === id && m.round === firstRound))
  );
  const report = {
    dryRun: !!input.dryRun,
    fencerId: fencer.id,
    status: plan.status,
    restoredMatchIds: plan.restoredMatchIds,
  };
  if (input.dryRun) return report;
  ctx.db.transaction(() => {
    ctx.db.updateFencer(fencer.id, { status: plan.status, exclusionReason: null });
    ctx.db.deleteAbandonSnapshot(fencer.id);
    const tableauTouched =
      plan.tableau !== state.tableau ||
      plan.consolation !== state.consolation ||
      plan.plate !== (state.plate ?? null);
    if (tableauTouched) {
      const plateIn = { ...plateInput(ctx, comp, session, slot), current: plan.plate };
      const settled = settleBracket(
        comp,
        session,
        plan.tableau,
        plan.consolation,
        false,
        slot,
        plateIn
      );
      persistTableau(ctx, comp, plan.tableau);
      writeSession(ctx, comp.id, {
        ...slotPatch(session, slot, {
          tableauMatches: plan.tableau,
          consolationBrackets: settled.brackets,
          ...(plateIn.settings || plan.plate ? { plate: settled.plate } : {}),
          finalResults: settled.finalResults,
        }),
        ...(session.currentPhase === PHASE.results ? { currentPhase: PHASE.tableau } : {}),
      });
    } else if (state.pools.length > 0) {
      persistPools(ctx, state.pools, plan.pools, plan.restoredMatchIds);
      // Match remis « à jouer » : l'état de session garde le statut NOT_STARTED
      const overallRanking = overallRankingOf(comp, plan.pools, sessionPoolHistory(session));
      writeSession(ctx, comp.id, { pools: plan.pools, overallRanking });
    }
    recordEvents(ctx, comp.id, [
      {
        type: EVENT.fencerReinstated,
        payload: {
          fencerId: fencer.id,
          restoredStatus: plan.status,
          restoredMatchIds: plan.restoredMatchIds,
        },
      },
    ]);
  });
  ctx.emitChange?.({ scope: 'fencers', competitionIds: [comp.id] });
  emitSession(ctx, comp.id);
  return report;
}

/** Statut des matchs remis à jouer (utilisé par les tests) */
export const NOT_STARTED = MatchStatus.NOT_STARTED;
