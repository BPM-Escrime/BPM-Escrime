/**
 * BPM - Escrime - Barrage des ex aequo à une barre (docs/adr/0049)
 * Coupe en attente (`barrage_pending`), poule de barrage (`generateBarrage`, BarrageGenerated),
 * scores par recordScore / clearScore (un fait, un chemin, ADR-0005), clôture (BarrageCompleted),
 * ordre appliqué par la coupe relancée. L'état de session `barrages` (un barrage par coupe,
 * phase et barre ; un seul en cours) est un cache du journal ; les règles sont dans le domaine
 * (shared/domain/ranking/barrage).
 * Licensed under GPL-3.0
 */
import { v4 as uuidv4 } from 'uuid';
import { MatchStatus, type Competition, type Fencer, type TiesAtBar } from '../../../shared/types';
import type {
  BarrageFact,
  CompetitionFacts,
} from '../../../shared/domain/journal/projectCompetition';
import type { TiedAtBar } from '../../../shared/domain/ranking/advancement';
import {
  BARRAGE_MAX_SCORE,
  barrageBouts,
  barrageComplete,
  barrageOfMatch,
  barragePool,
  barrageResolves,
  barragesStateOf,
  closedBarrageOrder,
  isObsoleteOpenBarrage,
  openBarrage,
  rankBarrage,
  withBarrage,
  type BarrageAt,
  type BarrageState,
  type PendingBarrage,
} from '../../../shared/domain/ranking/barrage';
import {
  cutPhaseKey,
  fillBound,
  pendingEntryBarrage,
} from '../../../shared/domain/formula/directEntries';
import {
  applyScoreToPool,
  buildMatchScores,
  computePoolRankingFor,
  validatePoolScore,
} from '../../../shared/domain/pools/poolOrchestration';
import { allowsVictoryTieBreak } from '../../../shared/domain/ranking/tieBreak';
import { CommandError, type CommandContext } from './context';
import { getCompetitionOrThrow } from './competitions';
import { EVENT, recordEvents } from './eventLog';
import { fencerRef, readSession } from './sessionView';
import { sessionEntryContext } from './directEntries';
import { sessionRound, writeSession } from './sport';
import { closedStagesOf } from './directEntries';
import { tableauQualificationOf } from '../../../shared/domain/formula/formulaV2';
import { isTableauEligible, isWithdrawn } from '../../../shared/domain/fencers/fencerStatus';

type Session = Record<string, unknown>;

/** Barrages en cours ou clos de l'épreuve (un par coupe) */
export const sessionBarrages = (session: Session): BarrageState[] => barragesStateOf(session);

/**
 * Phase dont le classement est coupé (identifiant de la formule) : le tour de poules `round` ;
 * sans formule v2, « pool-<round> »
 */
export function cutPhaseOf(comp: Competition, round: number): string {
  return cutPhaseKey(comp.settings?.formula, round);
}

/**
 * Ordre des barrages clos de la phase coupée (la coupe vérifie qu'il couvre ses ex aequo ; deux
 * barres d'une même phase ont des ex aequo disjoints)
 */
export function barrageOrderFor(session: Session, phase: string): string[] | undefined {
  return closedBarrageOrder(sessionBarrages(session), phase);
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
  return barrageResolves(sessionBarrages(session), phase, tied)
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

/**
 * Tableau composé par l'écran alors qu'un barrage clos départage la coupe (docs/adr/0049,
 * ADR-0040 : même fonction, mêmes entrées) : les tireurs placés doivent être ceux de la coupe du
 * moteur, ordre du barrage appliqué ; sinon `invalid_composition`
 */
export function assertCompositionFollowsBarrage(
  comp: Competition,
  session: Session,
  placed: ReadonlySet<unknown>,
  cutIds: () => string[]
): void {
  if (!barrageOrderFor(session, tableauCutPhase(comp, session))) return;
  const ids = cutIds();
  if (ids.length === placed.size && ids.every(id => placed.has(id))) return;
  throw new CommandError(
    'invalid_composition',
    'Tableau refusé : les qualifiés ne suivent pas le barrage joué (docs/adr/0049)'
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
 * Ex aequo rendus par la simulation (docs/adr/0049) : ceux de la coupe de qualification, sinon,
 * pour un barrage à la borne d'une entrée directe, ceux de la borne, marqués `barrage: true`
 */
export function simulatedTiedAtBar(
  tied: TiedAtBar | null,
  pending: PendingBarrage | null
): (TiedAtBar & { barrage?: true }) | null {
  if (tied) return flagBarrage(tied, pending);
  return pending?.entry
    ? { rank: pending.bar, fencerIds: pending.fencerIds, places: pending.places, barrage: true }
    : null;
}

/**
 * État à effacer une fois la coupe appliquée : barrage clos d'une coupe de qualification de la
 * phase (un barrage de borne d'entrée reste lu tant que l'épreuve lit la plage)
 */
export function appliedBarragePatch(
  session: Session,
  phase: string,
  isWithdrawnFencer: (fencerId: string) => boolean
): Session {
  const list = sessionBarrages(session);
  let changed = false;
  const next = list.flatMap(b => {
    // Barrage ouvert devenu inutile : effacé par la coupe qui passe sans lui (amendée le 2026-11-30)
    if (isObsoleteOpenBarrage(b, isWithdrawnFencer)) {
      changed = true;
      return [];
    }
    if (!b.order || b.phase !== phase) return [b];
    // Borne d'entrée : gardé (son ordre resservira), marqué appliqué (plus de réouverture)
    if (b.entry) {
      if (b.applied) return [b];
      changed = true;
      return [{ ...b, applied: true }];
    }
    // Coupe de qualification de la phase : effacé une fois la coupe appliquée
    changed = true;
    return [];
  });
  return changed ? barragesPatch(next) : {};
}

/**
 * Barrage ouvert devenu inutile (après un retrait, les ex aequo restants tiennent dans les
 * places) effacé par un tirage ou une écriture qui ne coupe pas de classement (tirage des
 * poules, groupe extrait) ; docs/adr/0049, amendée le 2026-11-30. Un barrage encore exigé reste.
 */
export function openBarrageDropPatch(
  session: Session,
  isWithdrawnFencer: (fencerId: string) => boolean
): Session {
  const list = sessionBarrages(session);
  const next = list.filter(b => !isObsoleteOpenBarrage(b, isWithdrawnFencer));
  return next.length === list.length ? {} : barragesPatch(next);
}

/** Tireurs retirés (abandon, forfait, exclusion) de l'épreuve, d'après la base */
export function withdrawnFencerOf(ctx: CommandContext, competitionId: string) {
  const withdrawn = new Set(
    ctx.db
      .getFencersByCompetition(competitionId)
      .filter(f => isWithdrawn(f))
      .map(f => f.id)
  );
  return (fencerId: string) => withdrawn.has(fencerId);
}

/** Écriture de la liste (l'ancien emplacement unique `barrage` est retiré) */
export const barragesPatch = (list: BarrageState[]): Session => ({
  barrages: list.length > 0 ? list : undefined,
  barrage: undefined,
});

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
  /**
   * Relance (docs/adr/0049, amendée le 2026-11-29) : annule le barrage ouvert (non clos) de la
   * même coupe et le recrée sur les ex aequo restants (tireur retiré par withdrawFencer avant)
   */
  replace?: boolean;
  dryRun?: boolean;
}

/** Ex aequo encore en lice (abandon, forfait, exclusion écartés) */
function activeTied(ctx: CommandContext, competitionId: string, ids: readonly string[]) {
  const byId = new Map(ctx.db.getFencersByCompetition(competitionId).map(f => [f.id, f]));
  return ids.filter(id => {
    const status = byId.get(id)?.status;
    return status !== undefined && isTableauEligible({ status });
  });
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
  const all = sessionBarrages(session);
  const sameCut = (b: BarrageState) => b.phase === input.at.phase && b.bar === input.at.bar;
  // Un seul barrage en cours à la fois (docs/adr/0049, amendée le 2026-11-29) ; `replace`
  // remplace celui de la même coupe
  const current = openBarrage(all);
  if (current && !(input.replace && sameCut(current))) {
    throw new CommandError(
      'barrage_pending',
      input.replace
        ? 'Un barrage d’une autre coupe est en cours : le jouer d’abord'
        : 'Un barrage est déjà en cours : le jouer d’abord, ou le relancer (replace)',
      {
        phase: current.phase,
        bar: current.bar,
        places: current.places,
        fencerIds: current.fencerIds,
      }
    );
  }
  if (input.replace && !current && all.some(b => !!b.order && sameCut(b))) {
    throw new CommandError(
      'round_closed',
      'Barrage clos : il ne se relance plus (annuler un score par clearScore le rouvre)'
    );
  }
  const barrages = current ? all.filter(b => b !== current) : all;
  const found = findPending(ctx, comp, session, input.at, sources);
  // Ex aequo retirés écartés : le barrage se joue entre ceux qui restent en lice
  const remaining = found ? activeTied(ctx, comp.id, found.fencerIds) : [];
  if (!found || remaining.length <= found.places) {
    throw new CommandError(
      'invalid_settings',
      found
        ? `Plus de barrage à jouer pour ${input.at.phase}, rang ${input.at.bar} : ${remaining.length} ex aequo en lice pour ${found.places} place(s)`
        : `Aucun barrage en attente pour ${input.at.phase}, rang ${input.at.bar}`
    );
  }
  const pending: PendingBarrage = { ...found, fencerIds: remaining };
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
    writeSession(ctx, comp.id, barragesPatch(withBarrage(barrages, barrageId, state)));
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

/** Barrage remplacé dans la liste de l'état */
function writeBarrage(
  ctx: CommandContext,
  competitionId: string,
  session: Session,
  state: BarrageState
) {
  writeSession(
    ctx,
    competitionId,
    barragesPatch(withBarrage(sessionBarrages(session), state.barrageId, state))
  );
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
  const state = barrageOfMatch(sessionBarrages(session), input.matchId);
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
  const pool = applyScoreToPool(state.pool, index, scores, false, new Date());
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
    writeBarrage(ctx, comp.id, session, next);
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
  const state = barrageOfMatch(sessionBarrages(session), input.matchId);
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
    writeBarrage(ctx, comp.id, session, { ...open, pool });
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
  return sessionBarrages(session).flatMap(state =>
    state.pool.matches.map(m => ({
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
    }))
  );
}

/**
 * Barrage d'une borne d'entrée directe (ADR-0048) : ex aequo à cheval sur la borne de fin d'une
 * entrée `from: <phase>` réglée en barrage (sinon : coupe de qualification)
 */
function isEntryBarrage(comp: Competition, fact: BarrageFact): boolean {
  const n = fact.fencerIds.length;
  const formula = comp.settings?.formula;
  return (formula?.phases ?? []).some(
    p =>
      (p.kind === 'pool' || p.kind === 'tableau') &&
      (p.entries ?? []).some(
        e =>
          e.from === fact.phase &&
          e.ties === 'barrage' &&
          // Entrée qui complète l'effectif (docs/adr/0082) : borne calculée, au plus
          // from − 1 + target − stopAt du tableau arrêté qui précède ; la coupe de la source
          // (qualifiés : plus que stopAt + X) est au-delà
          (e.ranks?.fill === true
            ? fact.bar <= fillBound(formula!, e)
            : e.ranks?.to !== undefined && fact.bar <= e.ranks.to && e.ranks.to < fact.bar + n - 1)
      )
  );
}

/**
 * Barrages de l'état reconstruits d'après le journal (rebuildCompetitionState, docs/adr/0049) :
 * en cours, clos non appliqués, et barrages de borne d'entrée (gardés, `applied` déduit du
 * journal : coupe ou tirage écrit après BarrageCompleted) ; un barrage de coupe de
 * qualification appliqué n'est plus dans l'état
 */
export function barragesFromFacts(
  comp: Competition,
  facts: CompetitionFacts,
  fencers: readonly Fencer[],
  now: Date = new Date()
): BarrageState[] {
  return facts.barrages.flatMap(fact => {
    const entry = isEntryBarrage(comp, fact);
    if (fact.order && fact.applied && !entry) return [];
    let pool = barragePool({
      barrageId: fact.barrageId,
      fencers: fact.fencerIds
        .map(id => fencers.find(f => f.id === id))
        .filter((f): f is Fencer => !!f),
      matches: fact.matches,
      now,
    });
    for (const mf of fact.matches) {
      const r = mf.result;
      if (!r || r.scoreA === undefined || r.scoreB === undefined) continue;
      const index = pool.matches.findIndex(m => m.id === mf.matchId);
      const winner =
        r.scoreA === r.scoreB && r.winnerId
          ? r.winnerId === mf.fencerAId
            ? ('A' as const)
            : ('B' as const)
          : undefined;
      pool = applyScoreToPool(
        pool,
        index,
        buildMatchScores(r.scoreA, r.scoreB, winner),
        false,
        new Date()
      );
    }
    const state: BarrageState = {
      barrageId: fact.barrageId,
      phase: fact.phase,
      bar: fact.bar,
      places: fact.places,
      fencerIds: [...fact.fencerIds],
      pool: { ...pool, isComplete: barrageComplete(pool) },
      maxScore: BARRAGE_MAX_SCORE,
      timerSeconds: barrageTimerSeconds(comp, fact.phase),
      ...(fact.order ? { order: [...fact.order], drawn: fact.drawn } : {}),
      ...(entry ? { entry: true } : {}),
      ...(entry && fact.order && fact.applied ? { applied: true } : {}),
    };
    return [state];
  });
}

/** Empreinte comparée par rebuildCompetitionState : barrages, scores, ordre, application */
export const barragesKey = (list: readonly BarrageState[]): string =>
  JSON.stringify(
    list.map(b => ({
      id: b.barrageId,
      scores: b.pool.matches.map(m =>
        m.status === MatchStatus.FINISHED ? [m.scoreA?.value, m.scoreB?.value] : null
      ),
      order: b.order ?? null,
      entry: !!b.entry,
      applied: !!b.applied,
    }))
  );
