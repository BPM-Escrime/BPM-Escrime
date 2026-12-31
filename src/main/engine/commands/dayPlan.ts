/**
 * BPM - Escrime - Plan publié de la journée (#2702, docs/adr/0079) : opérations de la journée
 * (docs/adr/0022, sans journal propre). Le domaine (shared/domain/dayPlan, planificateur) décide ;
 * le moteur lit le brouillon par le même appel que getDayTimeline, contrôle et écrit.
 * Licensed under GPL-3.0
 */
import type { DatabaseManager } from '../../../database';
import type {
  AnnouncedSchedule,
  DayPlanPin,
  DayPlanVersionInfo,
  PublishedDayPlan,
  PublishedDayPlanBlock,
} from '../../../shared/types/eventDay';
import {
  dayPlanMoves,
  nextPublishedBlocks,
  pinError,
  publishedEvents,
  startedAtOf,
} from '../../../shared/domain/dayPlan/dayPlan';
import {
  announcedScheduleOf,
  mergedSchedule,
} from '../../../shared/domain/dayPlan/announcedSchedule';
import { daySegment, playsRound } from '../../../shared/domain/dayTimeline/competitionDays';
import {
  blockMatchIdsOf,
  type ScheduleMatches,
} from '../../../shared/domain/dayTimeline/matchSchedule';
import type { PlannedBlock } from '../../../shared/domain/planning/dayPlanner';
import { logger, LogCategory, toError } from '../../../shared/services/logger';
import { CommandError, type CommandContext } from './context';
import type { StationHandler } from './stationSupport';
import { dayDraft } from './dayTimeline';
import { assignMatches } from './assignments';
import { readSession } from './sessionView';
import { sessionPools } from './sport';
import { competitionState } from './competitionState';
import { teamsState } from './teams';

type Ops =
  | 'getPublishedDayPlan'
  | 'listDayPlanVersions'
  | 'pinDayPlanBlock'
  | 'unpinDayPlanBlock'
  | 'publishDayPlan'
  | 'getAnnouncedSchedule';

function dayOrThrow(db: DatabaseManager, dayId: string) {
  const day = db.eventDays.getDay(dayId);
  if (!day) throw new CommandError('event_day_not_found', 'Journée multi-épreuves introuvable');
  return day;
}

const iso = (t: number) => new Date(t).toISOString();

/** Bloc du brouillon servi à l'agent et à l'écran après un déplacement */
const placedOf = (b: PlannedBlock) => ({
  blockId: b.id,
  strips: [...b.strips],
  start: iso(b.start),
  end: iso(b.end),
});

/**
 * Pistes publiées données aux poules tirées et pas commencées (ADR-0079 §5 ; l'appelant ne passe
 * que les blocs à venir du brouillon, une poule commencée est figée, ADR-0067 §3) : par
 * `assignMatches` de leur épreuve (ADR-0074 §4, sans événement), dans la transaction appelante
 */
function applyPoolStrips(ctx: CommandContext, blocks: ReadonlyArray<PublishedDayPlanBlock>) {
  const byCompetition = new Map<string, PublishedDayPlanBlock[]>();
  for (const b of blocks) {
    if (b.kind !== 'pool' || b.strips.length === 0) continue;
    byCompetition.set(b.competitionId, [...(byCompetition.get(b.competitionId) ?? []), b]);
  }
  for (const [competitionId, own] of byCompetition) {
    if (!ctx.db.getCompetition(competitionId)) continue;
    const pools = sessionPools(readSession(ctx, competitionId));
    const changes: Array<{ poolId: string; strips: number[] }> = [];
    pools.forEach((pool, i) => {
      const block = own.find(b => b.index === (pool.number ?? i + 1));
      if (!block) return;
      const current = pool.strips?.length ? pool.strips : pool.strip ? [pool.strip] : [];
      const same =
        current.length === block.strips.length && current.every((n, k) => n === block.strips[k]);
      if (!same && block.strips.length === Math.max(1, current.length))
        changes.push({ poolId: pool.id, strips: [...block.strips] });
    });
    if (changes.length > 0) assignMatches(ctx, { competitionId, pools: changes });
  }
}

/**
 * Début réel des blocs commencés jamais publiés (ADR-0079 §5) : premier score saisi de leurs
 * matchs, lu dans le journal de leur épreuve (ScoreRecorded)
 */
function realStarts(
  ctx: CommandContext,
  started: ReadonlyArray<PlannedBlock>
): Map<string, number> {
  const out = new Map<string, number>();
  for (const competitionId of new Set(started.map(b => b.eventId))) {
    const comp = ctx.db.getCompetition(competitionId);
    if (!comp) continue;
    const state = competitionState(readSession(ctx, competitionId), comp, teamsState(ctx, comp));
    const ids = blockMatchIdsOf(competitionId, {
      pools: (state?.pools ?? []) as ScheduleMatches['pools'],
      tableau: (state?.tableauMatches ?? []) as ScheduleMatches['tableau'],
    });
    const scoreAt = new Map<string, number>();
    for (const e of ctx.db.eventLog.getByTypes(competitionId, ['ScoreRecorded'])) {
      const matchId = (e.payload as { matchId?: unknown }).matchId;
      const at = Date.parse(e.at);
      if (typeof matchId !== 'string' || !Number.isFinite(at)) continue;
      scoreAt.set(matchId, Math.min(scoreAt.get(matchId) ?? Infinity, at));
    }
    for (const [blockId, t] of startedAtOf(ids, scoreAt))
      if (started.some(b => b.id === blockId)) out.set(blockId, t);
  }
  return out;
}

/**
 * Horaire annoncé d'une épreuve (ADR-0079 §3, §9) : dernière version publiée de sa journée,
 * sans auteur ni nom ; null sans version ou hors journée. Port du moteur lu aussi par le serveur
 * distant (§9), qui ne calcule rien.
 */
export function readAnnouncedSchedule(
  db: Pick<DatabaseManager, 'eventDays' | 'dayPlans' | 'daySplits'>,
  competitionId: string
): AnnouncedSchedule | null {
  const dayId = db.eventDays.getCompetitionDayId(competitionId);
  if (!dayId) return null;
  const scheduleOf = (id: string) => announcedScheduleOf(db.dayPlans.getVersion(id), competitionId);
  const splits = db.daySplits.list(competitionId);
  if (splits.length === 0) return scheduleOf(dayId);
  const current = db.eventDays.getCurrentDayId(competitionId);
  return mergedSchedule(
    db.daySplits.days(competitionId).map(d => {
      const segment = daySegment(dayId, splits, d.eventDayId)!;
      return {
        schedule: scheduleOf(d.eventDayId),
        plays: (kind: 'pool' | 'tableau', index: number) =>
          kind === 'pool' ? segment.pools : playsRound(segment, index),
        current: d.eventDayId === current,
      };
    })
  );
}

/**
 * Rediffusion à la publication (docs/adr/0079 §9) : le serveur distant de chaque épreuve du plan
 * renvoie l'horaire annoncé au kiosque et aux arènes. Port optionnel (MCP, tests : absent) ; une
 * panne du réseau ne fait jamais échouer la publication, déjà écrite.
 */
function notifyAnnounced(ctx: CommandContext, competitionIds: ReadonlyArray<string>): void {
  try {
    ctx.announced?.changed([...new Set(competitionIds)]);
  } catch (err) {
    logger.warn(
      LogCategory.NETWORK,
      '[dayPlan] Rediffusion de l’horaire annoncé impossible :',
      undefined,
      toError(err)
    );
  }
}

export const dayPlanHandlers: { [N in Ops]: StationHandler<N> } = {
  getAnnouncedSchedule: (ctx, { competitionId }) => {
    if (!ctx.db.getCompetition(competitionId))
      throw new CommandError('competition_not_found', 'Épreuve introuvable');
    return readAnnouncedSchedule(ctx.db, competitionId);
  },

  getPublishedDayPlan: (ctx, { dayId, version }) => {
    dayOrThrow(ctx.db, dayId);
    return ctx.db.dayPlans.getVersion(dayId, version);
  },

  listDayPlanVersions: (ctx, { dayId }): DayPlanVersionInfo[] => {
    dayOrThrow(ctx.db, dayId);
    let previous: PublishedDayPlan | null = null;
    return ctx.db.dayPlans.listVersions(dayId).map(v => {
      const info = {
        version: v.version,
        publishedAt: v.publishedAt,
        publishedBy: v.publishedBy,
        moves: dayPlanMoves(previous?.blocks ?? null, v.blocks),
      };
      previous = v;
      return info;
    });
  },

  pinDayPlanBlock: (ctx, { dayId, blockId, strips, start }) => {
    const day = dayOrThrow(ctx.db, dayId);
    const now = Date.now();
    const block = dayDraft(ctx, day, now).blocks.find(b => b.id === blockId);
    if (!block) throw new CommandError('invalid_input', `Bloc inconnu du plan : ${blockId}`);
    const error = pinError(block, strips, day.stripCount ?? 0);
    if (error === 'started')
      throw new CommandError(
        'day_plan_block_started',
        'Bloc déjà commencé : il ne se déplace plus'
      );
    if (error)
      throw new CommandError(
        'invalid_input',
        `${Math.max(1, block.strips.length)} piste(s) distincte(s) de la salle attendue(s), autant que le bloc`
      );
    const pin: DayPlanPin = { blockId, strips: [...strips], start };
    ctx.db.transaction(() => ctx.db.dayPlans.setPin(dayId, pin, iso(now)));
    // Placement obtenu et décalage éventuel, rendus à l'écran et à l'agent (ADR-0079 §4)
    const plan = dayDraft(ctx, day, now);
    const placed = plan.blocks.find(b => b.id === blockId);
    const shift = plan.alerts.find(a => a.type === 'pin_shifted' && a.blockId === blockId);
    return {
      pin,
      placed: placed ? placedOf(placed) : null,
      shifted:
        shift && shift.type === 'pin_shifted'
          ? { requested: iso(shift.requested), start: iso(shift.start), cause: shift.cause }
          : null,
    };
  },

  unpinDayPlanBlock: (ctx, { dayId, blockId }) => {
    dayOrThrow(ctx.db, dayId);
    return ctx.db.transaction(() => ctx.db.dayPlans.removePin(dayId, blockId));
  },

  publishDayPlan: (ctx, { dayId, expectedVersion, confirmMoves }) => {
    const day = dayOrThrow(ctx.db, dayId);
    const now = Date.now();
    let competitionIds: string[] = [];
    const result = ctx.db.transaction(() => {
      const previous = ctx.db.dayPlans.getVersion(dayId);
      const current = previous?.version ?? 0;
      if (current !== expectedVersion)
        throw new CommandError(
          'day_plan_stale',
          `Version ${current} publiée entre-temps : relire le plan puis publier`,
          { version: current }
        );
      const draft = dayDraft(ctx, day, now);
      const announced = new Set((previous?.blocks ?? []).map(b => b.id));
      const startedAt = realStarts(
        ctx,
        draft.blocks.filter(b => b.fixed && !announced.has(b.id))
      );
      const blocks = nextPublishedBlocks(
        draft.blocks.map(b => ({
          id: b.id,
          eventId: b.eventId,
          kind: b.kind,
          index: b.index,
          strips: b.strips,
          start: b.start,
          end: b.end,
          fixed: b.fixed,
        })),
        previous?.blocks ?? null,
        now,
        startedAt
      );
      const moves = dayPlanMoves(previous?.blocks ?? null, blocks);
      if (moves.length > 0 && !confirmMoves)
        throw new CommandError(
          'day_plan_moves_unconfirmed',
          `${moves.length} convocation(s) déplacée(s) : confirmer la publication`,
          { moves }
        );
      applyPoolStrips(
        ctx,
        blocks.filter(b => draft.blocks.some(d => d.id === b.id && !d.fixed))
      );
      const plan: PublishedDayPlan = {
        dayId,
        version: current + 1,
        publishedAt: iso(now),
        publishedBy: ctx.actor?.author ?? null,
        blocks,
        events: publishedEvents(blocks),
      };
      ctx.db.dayPlans.addVersion(plan);
      // Épingles des blocs commencés ou disparus : effacées (ADR-0079 §4)
      const open = new Set(draft.blocks.filter(b => !b.fixed).map(b => b.id));
      for (const p of ctx.db.dayPlans.listPins(dayId))
        if (!open.has(p.blockId)) ctx.db.dayPlans.removePin(dayId, p.blockId);
      competitionIds = plan.events.map(e => e.competitionId);
      return { version: plan.version, publishedAt: plan.publishedAt, moves };
    });
    notifyAnnounced(ctx, competitionIds);
    return result;
  },
};
