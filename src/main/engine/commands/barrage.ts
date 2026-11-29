/**
 * BPM - Escrime - Barrage des ex aequo à une barre (docs/adr/0049)
 * Coupe en attente (`barrage_pending`), poule de barrage (`generateBarrage`, BarrageGenerated),
 * scores par recordScore / clearScore (un fait, un chemin, ADR-0005), clôture (BarrageCompleted),
 * ordre appliqué par la coupe relancée puis état effacé. Les règles sont dans le domaine
 * (shared/domain/ranking/barrage) ; l'état de session `barrage` est un cache du journal.
 * Licensed under GPL-3.0
 */
import { v4 as uuidv4 } from 'uuid';
import { MatchStatus, type Competition, type TiesAtBar } from '../../../shared/types';
import type { TiedAtBar } from '../../../shared/domain/ranking/advancement';
import {
  BARRAGE_MAX_SCORE,
  barrageBouts,
  barrageComplete,
  barragePool,
  barrageStateOf,
  rankBarrage,
  type BarrageAt,
  type BarrageState,
  type PendingBarrage,
} from '../../../shared/domain/ranking/barrage';
import { pendingEntryBarrage, poolPhaseIndex } from '../../../shared/domain/formula/directEntries';
import {
  applyScoreToPool,
  buildMatchScores,
  computePoolRankingFor,
  validatePoolScore,
} from '../../../shared/utils/poolOrchestration';
import { allowsVictoryTieBreak } from '../../../shared/utils/tieBreak';
import { CommandError, type CommandContext } from './context';
import { getCompetitionOrThrow } from './competitions';
import { EVENT, recordEvents } from './eventLog';
import { fencerRef, readSession } from './sessionView';
import { sessionEntryContext } from './directEntries';
import { sessionRound, writeSession } from './sport';
import { closedStagesOf } from './directEntries';
import { tableauQualificationOf } from '../../../shared/domain/formula/formulaV2';

type Session = Record<string, unknown>;

/** Barrage en cours ou clos de l'épreuve */
export const sessionBarrage = (session: Session): BarrageState | null =>
  barrageStateOf(session.barrage);

/**
 * Phase dont le classement est coupé (identifiant de la formule) : le tour de poules `round` ;
 * sans formule v2, « pool-<round> »
 */
export function cutPhaseOf(comp: Competition, round: number): string {
  const f = comp.settings?.formula;
  const i = f ? poolPhaseIndex(f, round) : -1;
  return i >= 0 ? f!.phases[i].id : `pool-${round}`;
}

/** Ordre clos du barrage pour la phase coupée (la coupe vérifie qu'il couvre les ex aequo) */
export function barrageOrderFor(session: Session, phase: string): string[] | undefined {
  const s = sessionBarrage(session);
  return s?.order && s.phase === phase ? s.order : undefined;
}

/**
 * Coupe de qualification réglée en 'barrage' : barrage en attente si des ex aequo dépassent les
 * places sans barrage clos qui les couvre ; null sinon
 */
export function cutBarrage(
  ties: TiesAtBar | undefined,
  tied: TiedAtBar | null,
  phase: string,
  session: Session
): PendingBarrage | null {
  if (ties !== 'barrage' || !tied) return null;
  const s = sessionBarrage(session);
  const resolved =
    !!s?.order &&
    s.phase === phase &&
    s.bar === tied.rank &&
    tied.fencerIds.every(id => s.order!.includes(id));
  return resolved
    ? null
    : { phase, bar: tied.rank, places: tied.places, fencerIds: tied.fencerIds };
}

/** Barrage en attente à la borne d'une entrée directe de la formule (ADR-0048) */
export function entryBarragePending(
  ctx: CommandContext,
  comp: Competition,
  session: Session
): PendingBarrage | null {
  const ec = sessionEntryContext(comp, session, ctx.db.getFencersByCompetition(comp.id));
  return ec ? pendingEntryBarrage(comp.settings?.formula, ec) : null;
}

/** Phase coupée par le tirage du tableau : dernier tour de poules joué */
export const tableauCutPhase = (comp: Competition, session: Session): string =>
  cutPhaseOf(comp, sessionRound(session));

/**
 * Barrage en attente au tirage du tableau : coupe de qualification (réglage de la commande, sinon
 * de la formule), puis bornes des entrées directes
 */
export function tableauBarrage(
  ctx: CommandContext,
  comp: Competition,
  session: Session,
  ties: TiesAtBar | undefined,
  tied: TiedAtBar | null
): PendingBarrage | null {
  const f = comp.settings?.formula;
  const effective =
    ties ?? (f ? tableauQualificationOf(f, closedStagesOf(session))?.ties : undefined);
  return (
    cutBarrage(effective, tied, tableauCutPhase(comp, session), session) ??
    entryBarragePending(ctx, comp, session)
  );
}

/** Refus de la coupe tant que le barrage n'est pas joué (simulation : rendu seulement) */
export function assertBarrage(pending: PendingBarrage | null, dryRun?: boolean): void {
  if (!pending || dryRun) return;
  // Détails du refus : ex aequo et places (docs/adr/0049, « Déroulé »)
  throw new CommandError(
    'barrage_pending',
    `Barrage à jouer (${pending.phase}, rang ${pending.bar}) : ${pending.fencerIds.length} ex aequo pour ${pending.places} place(s), generateBarrage puis relancer la coupe`,
    {
      phase: pending.phase,
      bar: pending.bar,
      places: pending.places,
      fencerIds: pending.fencerIds,
      ...(pending.entry ? { entry: true } : {}),
    }
  );
}

/**
 * Ex aequo à la barre rendus par la simulation (docs/adr/0049) : `barrage: true` quand ils
 * sont départagés par le barrage en attente de cette coupe
 */
export function flagBarrage<T extends TiedAtBar>(
  tied: T,
  pending: PendingBarrage | null
): T & { barrage?: true } {
  return pending && !pending.entry && pending.bar === tied.rank ? { ...tied, barrage: true } : tied;
}

/**
 * État à effacer une fois la coupe appliquée : barrage clos d'une coupe de qualification de la
 * phase (un barrage de borne d'entrée reste lu tant que l'épreuve lit la plage)
 */
export function appliedBarragePatch(session: Session, phase: string): Session {
  const s = sessionBarrage(session);
  if (!s?.order || s.phase !== phase) return {};
  // Borne d'entrée : gardé (son ordre resservira), marqué appliqué (plus de réouverture)
  return s.entry ? (s.applied ? {} : { barrage: { ...s, applied: true } }) : { barrage: undefined };
}

/**
 * Simulation d'une commande de coupe (closePoolRound, generateTableau, splitCompetition) : son
 * barrage en attente ; passée par le gestionnaire du contrat (pas de dépendance circulaire)
 */
export type BarrageSource = (competitionId: string) => PendingBarrage | null | undefined;

/** Barrage en attente désigné par `at` (phase et borne) ; null : aucun */
function findPending(
  ctx: CommandContext,
  comp: Competition,
  session: Session,
  at: BarrageAt,
  sources: readonly BarrageSource[]
): PendingBarrage | null {
  const found: PendingBarrage[] = [];
  const entry = entryBarragePending(ctx, comp, session);
  if (entry) found.push(entry);
  for (const source of sources) {
    try {
      const p = source(comp.id);
      if (p) found.push(p);
    } catch {
      // Coupe qui ne s'applique pas à l'état courant
    }
  }
  return found.find(p => p.phase === at.phase && p.bar === at.bar) ?? null;
}

export interface GenerateBarrageInput {
  competitionId: string;
  at: BarrageAt;
  dryRun?: boolean;
}

/** Poule de barrage des ex aequo d'une coupe en attente (BarrageGenerated) */
export function generateBarrage(
  ctx: CommandContext,
  input: GenerateBarrageInput,
  sources: readonly BarrageSource[] = [],
  now: Date = new Date()
) {
  const comp = getCompetitionOrThrow(ctx, input.competitionId);
  if (comp.isTeamEvent) {
    throw new CommandError(
      'unsupported_format',
      'Épreuve par équipes : pas de barrage (team_brick_unsupported, docs/adr/0049)'
    );
  }
  const session = readSession(ctx, comp.id);
  const current = sessionBarrage(session);
  if (current && !current.order) {
    throw new CommandError('barrage_pending', 'Un barrage est déjà en cours : le jouer d’abord');
  }
  const pending = findPending(ctx, comp, session, input.at, sources);
  if (!pending) {
    throw new CommandError(
      'invalid_settings',
      `Aucun barrage en attente pour ${input.at.phase}, rang ${input.at.bar}`
    );
  }
  const barrageId = uuidv4();
  const bouts = barrageBouts(pending.fencerIds).map(([a, b]) => ({
    matchId: uuidv4(),
    fencerAId: a,
    fencerBId: b,
  }));
  const report = {
    dryRun: !!input.dryRun,
    barrageId,
    phase: pending.phase,
    bar: pending.bar,
    places: pending.places,
    fencerIds: pending.fencerIds,
    matches: bouts,
    maxScore: BARRAGE_MAX_SCORE,
    timerSeconds: barrageTimerSeconds(comp, pending.phase),
  };
  if (input.dryRun) return report;
  const fencers = ctx.db.getFencersByCompetition(comp.id);
  const state: BarrageState = {
    barrageId,
    phase: pending.phase,
    bar: pending.bar,
    places: pending.places,
    fencerIds: pending.fencerIds,
    pool: barragePool({
      barrageId,
      fencers: pending.fencerIds
        .map(id => fencers.find(f => f.id === id))
        .filter((f): f is NonNullable<typeof f> => !!f),
      matches: bouts,
      now,
    }),
    maxScore: BARRAGE_MAX_SCORE,
    timerSeconds: barrageTimerSeconds(comp, pending.phase),
    ...(pending.entry ? { entry: true } : {}),
  };
  ctx.db.transaction(() => {
    writeBarrage(ctx, comp.id, state);
    recordEvents(ctx, comp.id, [
      {
        type: EVENT.barrageGenerated,
        payload: {
          barrageId,
          phase: pending.phase,
          bar: pending.bar,
          places: pending.places,
          fencerIds: pending.fencerIds,
          matches: bouts,
          maxScore: BARRAGE_MAX_SCORE,
        },
      },
    ]);
  });
  ctx.emitChange?.({ scope: 'session', competitionIds: [comp.id] });
  pushBarrageToStrips(ctx, comp.id, state);
  return report;
}

/**
 * Tablettes et appareils de piste (docs/adr/0049) : la poule de barrage est envoyée au serveur
 * distant comme une poule (première piste libre), matchs marqués `barrageId`, limite de
 * 5 touches (`maxScore` du match) ; la fin de match revient par recordScore. Serveur arrêté :
 * rien à envoyer.
 */
function pushBarrageToStrips(ctx: CommandContext, competitionId: string, state: BarrageState) {
  const server = ctx.remote?.admin?.server(competitionId);
  if (!server) return;
  server.assignPools([
    {
      poolId: state.barrageId,
      poolNumber: 1,
      strip: null,
      fencers: state.pool.fencers,
      matches: state.pool.matches.map(m => ({
        ...m,
        poolId: state.barrageId,
        barrageId: state.barrageId,
        maxScore: state.maxScore,
        ...(state.timerSeconds ? { timerSeconds: state.timerSeconds } : {}),
      })),
    },
  ] as never);
}

/**
 * Durée d'un match de barrage (docs/adr/0049) : celle des matchs du tour de poules d'où vient le
 * classement coupé ; sinon le réglage des poules de l'épreuve, puis 3 minutes
 */
export function barrageTimerSeconds(comp: Competition, phase: string): number {
  const p = comp.settings?.formula?.phases.find(x => x.id === phase);
  if (p?.kind === 'pool' && p.timerSeconds > 0) return p.timerSeconds;
  return comp.settings?.defaultPoolTimerSeconds ?? 180;
}

function writeBarrage(ctx: CommandContext, competitionId: string, state: BarrageState | null) {
  writeSession(ctx, competitionId, { barrage: state ?? undefined });
}

export interface BarrageScoreInput {
  matchId: string;
  scoreA: number;
  scoreB: number;
  winner?: 'A' | 'B';
  specialStatus?: string;
  priority?: 'A' | 'B';
  dryRun?: boolean;
}

/**
 * Score d'un match de barrage (recordScore) : mêmes contrôles qu'en poule, 5 touches ; le
 * dernier score clôt le barrage (classement, tirage d'une égalité absolue, BarrageCompleted).
 * null : le match n'est pas un match de barrage.
 */
export function recordBarrageScore(
  ctx: CommandContext,
  comp: Competition,
  session: Session,
  input: BarrageScoreInput,
  random: () => number = Math.random
) {
  const state = sessionBarrage(session);
  const index = state?.pool.matches.findIndex(m => m.id === input.matchId) ?? -1;
  if (!state || index < 0) return null;
  if (state.order) {
    throw new CommandError('round_closed', 'Barrage clos : annuler un score pour le rouvrir');
  }
  if (input.specialStatus) {
    throw new CommandError(
      'unsupported_format',
      'Barrage : abandon, forfait et exclusion par le retrait du tireur'
    );
  }
  const error = validatePoolScore({
    scoreA: input.scoreA,
    scoreB: input.scoreB,
    maxScore: state.maxScore,
    winner: input.winner,
    priority: input.priority,
    isLaserSabre: false,
    tieByVictory: allowsVictoryTieBreak(comp.weapon),
  });
  if (error) throw new CommandError(error, `Score refusé : ${error}`);
  const scores = buildMatchScores(
    input.scoreA,
    input.scoreB,
    input.winner,
    undefined,
    input.priority
  );
  const pool = applyScoreToPool(state.pool, index, scores, false);
  const match = pool.matches[index];
  const winnerId = scores.scoreA.isVictory
    ? (match.fencerA?.id ?? null)
    : scores.scoreB.isVictory
      ? (match.fencerB?.id ?? null)
      : null;
  const closed = barrageComplete(pool) ? rankBarrage(pool, random) : null;
  const next: BarrageState = { ...state, pool, ...(closed ?? {}) };
  const report = {
    dryRun: !!input.dryRun,
    kind: 'barrage' as const,
    matchId: input.matchId,
    barrageId: state.barrageId,
    winnerId,
    completed: !!closed,
    order: closed?.order ?? null,
  };
  if (input.dryRun) return report;
  ctx.db.transaction(() => {
    writeBarrage(ctx, comp.id, next);
    recordEvents(ctx, comp.id, [
      {
        type: EVENT.scoreRecorded,
        payload: {
          matchId: input.matchId,
          barrageId: state.barrageId,
          scoreA: input.scoreA,
          scoreB: input.scoreB,
          winnerId,
        },
      },
      ...(closed
        ? [
            {
              type: EVENT.barrageCompleted,
              payload: { barrageId: state.barrageId, order: closed.order, drawn: closed.drawn },
            },
          ]
        : []),
    ]);
  });
  ctx.emitChange?.({ scope: 'session', competitionIds: [comp.id] });
  return report;
}

/**
 * Score annulé d'un match de barrage (clearScore) : le barrage clos se rouvre, tant que la coupe
 * ne l'a pas appliqué (état effacé). null : le match n'est pas un match de barrage.
 */
export function clearBarrageScore(
  ctx: CommandContext,
  comp: Competition,
  session: Session,
  input: { matchId: string; dryRun?: boolean },
  now: Date = new Date()
) {
  const state = sessionBarrage(session);
  const index = state?.pool.matches.findIndex(m => m.id === input.matchId) ?? -1;
  if (!state || index < 0) return null;
  // Coupe déjà appliquée (borne d'entrée, phase tirée) : le barrage ne se rouvre plus
  if (state.applied) {
    throw new CommandError(
      'round_closed',
      'Barrage appliqué : la phase qui reçoit l’entrée est tirée, le barrage ne se rouvre plus'
    );
  }
  const report = { dryRun: !!input.dryRun, kind: 'barrage' as const, matchId: input.matchId };
  if (input.dryRun) return report;
  const pool = {
    ...state.pool,
    matches: state.pool.matches.map((m, i) =>
      i === index
        ? { ...m, scoreA: null, scoreB: null, status: MatchStatus.NOT_STARTED, updatedAt: now }
        : m
    ),
    isComplete: false,
    updatedAt: now,
  };
  pool.ranking = computePoolRankingFor(pool, false);
  const { order: _o, drawn: _d, ...open } = state;
  ctx.db.transaction(() => {
    writeBarrage(ctx, comp.id, { ...open, pool });
    recordEvents(ctx, comp.id, [
      {
        type: EVENT.scoreCleared,
        payload: { matchId: input.matchId, barrageId: state.barrageId },
      },
    ]);
  });
  ctx.emitChange?.({ scope: 'session', competitionIds: [comp.id] });
  return report;
}

/** Matchs du barrage pour listMatches (`kind: 'barrage'`) */
export function barrageMatchItems(session: Session) {
  const state = sessionBarrage(session);
  if (!state) return [];
  return state.pool.matches.map(m => ({
    matchId: m.id,
    kind: 'barrage' as const,
    poolNumber: null,
    round: null,
    fencerA: fencerRef(m.fencerA),
    fencerB: fencerRef(m.fencerB),
    scoreA: m.scoreA?.value ?? null,
    scoreB: m.scoreB?.value ?? null,
    state: (m.status === MatchStatus.FINISHED ? 'done' : 'ready') as 'done' | 'ready',
    strip: null,
  }));
}
