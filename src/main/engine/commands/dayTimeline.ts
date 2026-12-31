/**
 * BPM - Escrime - État temporel d'une journée : onglet Salle (#2706, docs/adr/0067)
 * Lit les faits (état projeté des épreuves, journal, pistes et arènes de la journée, réglages du
 * poste) et les confie au domaine (shared/domain/dayTimeline) : fin estimée par le planificateur
 * recalé, pastille rouge « blocage » ; heure prévue des matchs d'une épreuve (docs/adr/0070).
 * Plan publié et blocs déplacés (docs/adr/0079) : lus ici, écrits par dayPlan.ts.
 * Lecture seule : ni journal, ni écriture.
 * Licensed under GPL-3.0
 */
import type { DatabaseManager } from '../../../database';
import type { Competition } from '../../../shared/types';
import type {
  DayTimeline,
  DayTimelinePlan,
  DayUnavailability,
  DayTimelineRow,
  MatchSchedule,
  StripRule,
} from '../../../shared/types/eventDay';
import {
  announcedStart,
  availabilityFactsOf,
  blockSignals,
  blockedThresholdMinutes,
  dayPlanOf,
  formulaFactsOf,
  latestActivity,
  localTimeAt,
  minutesToMs,
  nextRoundIsLater,
  observedFor,
  poolFactsOf,
  refereesByWeapon,
  restMinutesOf,
  tableauFactsOf,
  timelineFencerCount,
  timelineStatus,
  trackFirstSeen,
  waitingKeys,
  type CompetitionFacts,
  type DayFacts,
  type DayPlanView,
  type PoolFact,
  type TableauRoundFact,
} from '../../../shared/domain/dayTimeline/dayTimeline';
import {
  blockMatchIdsOf,
  matchScheduleOf,
  type ScheduleMatches,
} from '../../../shared/domain/dayTimeline/matchSchedule';
import { durationSources } from '../../../shared/domain/durations/matchDurations';
import type {
  DayEntry,
  DayRefereePerson,
  RefereeFencing,
} from '../../../shared/domain/dayTimeline/dayPeople';
import {
  dayEntriesOf,
  tableauLosers,
  type TableauResultLike,
} from '../../../shared/domain/dayTimeline/dayPeople';
import { isoDay } from '../../../shared/utils/birthDate';
import {
  blockLateMinutes,
  eventLateMinutes,
  lateThresholdMinutes,
} from '../../../shared/domain/dayPlan/dayPlan';
import type { PublishedDayPlan } from '../../../shared/types/eventDay';
import { resolveCompetitionSettings } from '../../../shared/domain/formula/customFormulaSettings';
import {
  competitionProgressOf,
  type CompetitionProgress,
} from '../../../shared/domain/progress/competitionProgress';
import { CommandError, type CommandContext } from './context';
import { estimateQualified } from '../../../shared/domain/tableau/tableauSkeleton';
import { localToday } from '../../../database/repos/daySplitRepo';
import { tableauQualificationOf } from '../../../shared/domain/formula/formulaV2';
import { daySegment, startedRoundSizes } from '../../../shared/domain/dayTimeline/competitionDays';
import { buildReplayDay } from '../../../shared/domain/dayTimeline/dayReplay';
import { competitionState } from './competitionState';
import { progressInputOf } from './competitionProgress';
import {
  formulaEndOf,
  isCompetitionDone,
  type FormulaEnd,
} from '../../../shared/domain/progress/competitionEnd';
import { readSession } from './sessionView';
import { teamsState } from './teams';
import { readDayResources } from './dayResources';

/** État projeté résumé d'une épreuve, relu tant que ses révisions n'ont pas changé (ADR-0067) */
interface Projected {
  revision: number;
  sessionRevision: number;
  progress: CompetitionProgress;
  poolFacts: PoolFact[];
  tableauFacts: TableauRoundFact[];
  /** Tours du tableau commencés (docs/adr/0119 §7) */
  startedSizes: number[];
  /** Poule de chaque tireur, poules tirées (docs/adr/0071 §2) */
  poolOf: Record<string, number>;
  /** Tireurs battus au tableau (docs/adr/0071 §2) */
  tableauLosers: Set<string>;
}
const projections = new WeakMap<DatabaseManager, Map<string, Projected>>();

/** Avancement et faits des poules et du tableau ; projection seulement si une révision a bougé */
function projected(ctx: CommandContext, comp: Competition): Projected {
  let cache = projections.get(ctx.db);
  if (!cache) projections.set(ctx.db, (cache = new Map()));
  const session = readSession(ctx, comp.id);
  const revision = ctx.db.eventLog.getRevision(comp.id);
  const sessionRevision = typeof session.revision === 'number' ? session.revision : 0;
  const hit = cache.get(comp.id);
  if (hit && hit.revision === revision && hit.sessionRevision === sessionRevision) return hit;
  const state = competitionState(session, comp, teamsState(ctx, comp));
  const next: Projected = {
    revision,
    sessionRevision,
    progress: competitionProgressOf(progressInputOf(state)),
    poolFacts: poolFactsOf(state?.pools ?? []),
    tableauFacts: tableauFactsOf(state?.tableauMatches ?? []),
    startedSizes: startedRoundSizes((state?.tableauMatches ?? []) as never),
    poolOf: poolOfFencers(state?.pools ?? []),
    tableauLosers: tableauLosers((state?.tableauMatches ?? []) as TableauResultLike[]),
  };
  cache.set(comp.id, next);
  return next;
}

/** Tableau construit d'une épreuve : taille du premier tour et tours commencés (ADR-0119 §7) */
export function tableauStateOf(
  ctx: CommandContext,
  comp: Competition
): { builtSize: number | null; startedSizes: number[] } {
  const { tableauFacts, startedSizes } = projected(ctx, comp);
  return {
    builtSize: tableauFacts.length ? Math.max(...tableauFacts.map(r => r.size)) : null,
    startedSizes,
  };
}

/** Heure de reprise supposée d'une journée suivante sans horaire saisi */
const DEFAULT_RESUME_TIME = '09:00';

/** Règle de qualification vers le tableau de la formule ; absente : tous passent */
function qualificationRuleOf(comp: Competition) {
  const { formula } = resolveCompetitionSettings(comp.weapon, comp.settings);
  return formula ? tableauQualificationOf(formula) : undefined;
}

/** Numéro de poule de chaque tireur des poules tirées */
function poolOfFencers(
  pools: ReadonlyArray<{ number?: number; fencers?: ReadonlyArray<unknown> }>
): Record<string, number> {
  const out: Record<string, number> = {};
  pools.forEach((p, i) => {
    for (const f of p.fencers ?? []) {
      const id = (f as { id?: unknown } | null)?.id;
      if (typeof id === 'string') out[id] = p.number ?? i + 1;
    }
  });
  return out;
}

/** Premières observations des attentes, par base ouverte et par journée (ADR-0067 §4) */
const firstSeen = new WeakMap<DatabaseManager, Map<string, Map<string, number>>>();

const ms = (iso: string | null | undefined): number | null => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : null;
};
const iso = (t: number): string => new Date(t).toISOString();

function lastActivity(db: DatabaseManager, competitionId: string): number | null {
  return latestActivity([
    ms(db.eventLog.getLastEventAt(competitionId)),
    ms(db.getSessionUpdatedAt(competitionId)),
  ]);
}

type StoredDay = NonNullable<ReturnType<DatabaseManager['eventDays']['getDay']>>;

/**
 * Faits d'une journée confiés au planificateur, lus une fois pour `getDayTimeline` et
 * `getMatchSchedule` (docs/adr/0070 §2 : même estimation pour un même instant)
 */
function readDayFacts(ctx: CommandContext, day: StoredDay, now: number) {
  const { db } = ctx;
  const restMinutes = restMinutesOf(db.settings.getSetting('dayRestMinutes'));
  let durations;
  try {
    durations = durationSources(db.settings.getSetting('matchDurations'));
  } catch {
    durations = undefined;
  }

  const rows: Array<
    Omit<DayTimelineRow, 'estimatedEnd' | 'announcedEnd' | 'lateMinutes' | 'status' | 'blocks'>
  > = [];
  const facts: CompetitionFacts[] = [];
  const entries: DayEntry[] = [];
  const activity = new Map<string, number | null>();
  const formulaEnds = new Map<string, FormulaEnd>();
  day.competitionIds.forEach((id, order) => {
    const comp = db.getCompetition(id);
    if (!comp) return;
    const cached = projected(ctx, comp);
    const fencers = db.getFencersByCompetition(id);
    const { progress } = cached;
    // Fin de la formule (réglages effectifs, comme l'écran) : dernier tour sans suite (ADR-0067 §4)
    const end = formulaEndOf(resolveCompetitionSettings(comp.weapon, comp.settings));
    formulaEnds.set(id, end);
    const finished = isCompetitionDone(progress, end);
    const start = announcedStart(comp.settings?.schedule);
    const dateIso =
      comp.date instanceof Date ? localDate(comp.date) : String(comp.date ?? '') || day.date;
    const last = lastActivity(db, id);
    activity.set(id, last);
    rows.push({
      competitionId: id,
      title: comp.title,
      weapon: String(comp.weapon ?? ''),
      gender: String(comp.gender ?? ''),
      category: String(comp.category ?? ''),
      ...progress,
      announcedStart: start,
    });
    // Épreuve répartie (docs/adr/0119 §3, §4) : tours, date et heure de reprise de la journée
    const splits = db.daySplits.list(id);
    const segment =
      splits.length > 0
        ? daySegment(db.eventDays.getCompetitionDayId(id) ?? day.id, splits, day.id)
        : null;
    const resumed = !!segment && !segment.pools;
    facts.push({
      id,
      weapon: String(comp.weapon ?? ''),
      gender: comp.gender != null ? String(comp.gender) : undefined,
      category: comp.category != null ? String(comp.category) : undefined,
      fencers: timelineFencerCount(fencers.map(f => f.status)),
      team: !!comp.isTeamEvent,
      scratchAt: resumed
        ? // Sans heure connue : début de la date de la journée, jamais « maintenant » la veille
          (localTimeAt(day.date, segment.scratchAt ?? start) ??
          (day.date > localToday(new Date(now))
            ? localTimeAt(day.date, DEFAULT_RESUME_TIME)
            : null))
        : localTimeAt(dateIso || day.date, start),
      ...(segment
        ? {
            segment,
            expectedQualifiers: estimateQualified({
              checkedIn: timelineFencerCount(fencers.map(f => f.status)),
              advancement: qualificationRuleOf(comp),
            }).expected,
          }
        : {}),
      order,
      ...formulaFactsOf(comp.settings),
      poolFacts: cached.poolFacts,
      tableauFacts: cached.tableauFacts,
      lastActivityAt: last,
      finished,
      // Pistes hors service pour l'épreuve (setStripAvailability, ADR-0015 ; docs/adr/0068 §4)
      closedStrips: db.stripPlans.getStripPlan(id).unavailable,
    });
    // Inscriptions retenues par le domaine (docs/adr/0071 §1-2) ; date de naissance normalisée
    entries.push(
      ...dayEntriesOf(
        { competitionId: id, team: !!comp.isTeamEvent },
        fencers.map(f => ({
          id: f.id,
          status: f.status,
          license: f.license,
          lastName: f.lastName,
          firstName: f.firstName,
          birthDate: isoDay(f.birthDate),
        })),
        cached.poolOf,
        cached.tableauLosers
      )
    );
  });

  // Arbitres « toutes armes » comptés pour chaque arme du jour ; présences datées (docs/adr/0068)
  const dayWeapons = facts.map(f => f.weapon);
  const stored = db.eventDays.listReferees(day.id);
  const dayReferees = stored.map(r => ({ id: r.id, weapons: r.weapons ?? [] }));
  const windows = db.dayUnavailability.list(day.id);
  const dayFacts: DayFacts = {
    competitions: facts,
    stripCount: day.stripCount ?? 0,
    stripRules: db.stripRules.getStripRules(day.id) as Record<number, StripRule>,
    referees: refereesByWeapon(
      dayReferees.map(r => r.weapons),
      dayWeapons
    ),
    ...availabilityFactsOf(windows, dayReferees, dayWeapons),
    durations,
    restMs: minutesToMs(restMinutes),
    entries,
    refereePeople: refereePeopleOf(stored),
    // Blocs déplacés du brouillon (docs/adr/0079 §4)
    pins: db.dayPlans
      .listPins(day.id)
      .map(p => ({ id: p.blockId, strips: [...p.strips], start: Date.parse(p.start) }))
      .filter(p => Number.isFinite(p.start)),
    now,
  };
  return { rows, facts, activity, formulaEnds, windows, restMinutes, dayFacts };
}

/**
 * Arbitres de la journée vus comme personnes (docs/adr/0071 §1) : licence et nom ; aucune date de
 * naissance n'est enregistrée pour un arbitre, le lien passe donc par la licence
 */
function refereePeopleOf(
  stored: ReturnType<DatabaseManager['eventDays']['listReferees']>
): DayRefereePerson[] {
  return stored.map(r => ({
    id: r.id,
    weapons: r.weapons ?? [],
    license: r.license,
    lastName: r.lastName,
    firstName: r.firstName,
  }));
}

/** État temporel de la journée (getDayTimeline) ; `now` injecté pour les tests */
export function getDayTimeline(
  ctx: CommandContext,
  dayId: string,
  now: number = Date.now()
): DayTimeline {
  const { db } = ctx;
  const day = db.eventDays.getDay(dayId);
  if (!day) throw new CommandError('event_day_not_found', 'Journée multi-épreuves introuvable');
  const blockedAlert = db.settings.getSetting('dayBlockedAlert') !== false;
  const blockedMinutes = blockedThresholdMinutes(db.settings.getSetting('dayBlockedMinutes'));
  const { rows, facts, activity, formulaEnds, windows, restMinutes, dayFacts } = readDayFacts(
    ctx,
    day,
    now
  );
  const { ends, plan, fencing } = dayPlanOf(dayFacts);
  // Plan publié (docs/adr/0079) : heures annoncées, retard, orange et bleu
  const published = db.dayPlans.getVersion(dayId);
  const lateThreshold = lateThresholdMinutes(db.settings.getSetting('dayLateMinutes'));
  const announcedEnds = new Map(
    (published?.events ?? []).map(e => [e.competitionId, e.end] as const)
  );

  // Saisie distante : pistes libres avec travail en attente, matchs chargés sans touche
  const keys =
    blockedAlert && ctx.station
      ? waitingKeys(
          ctx.station.dayStrips.board(dayId)?.strips ?? [],
          ctx.station.dayStrips.arenas(dayId)
        )
      : [];
  let byDay = firstSeen.get(db);
  if (!byDay) firstSeen.set(db, (byDay = new Map()));
  const seen = trackFirstSeen(byDay.get(dayId) ?? new Map(), keys, now);
  byDay.set(dayId, seen);

  const lastDays = new Map<
    string,
    { ends: Map<string, number | null>; announced: Map<string, string | null> }
  >();
  const lastDayOf = (competitionId: string) => {
    if (db.daySplits.list(competitionId).length === 0) return null;
    const days = db.daySplits.days(competitionId);
    const lastId = days[days.length - 1]?.eventDayId;
    const lastDay = lastId && lastId !== dayId ? db.eventDays.getDay(lastId) : null;
    if (!lastDay) return null;
    let hit = lastDays.get(lastDay.id);
    if (!hit) {
      hit = {
        ends: dayPlanOf(readDayFacts(ctx, lastDay, now).dayFacts).ends,
        announced: new Map(
          (db.dayPlans.getVersion(lastDay.id)?.events ?? []).map(e => [e.competitionId, e.end])
        ),
      };
      lastDays.set(lastDay.id, hit);
    }
    return hit;
  };

  const threshold = minutesToMs(blockedMinutes);
  const competitions: DayTimelineRow[] = rows.map((row, i) => {
    const f = facts[i];
    const blocks =
      blockedAlert && !f.finished
        ? blockSignals(
            {
              phase: row.phase,
              matchesEntered: row.matchesEntered,
              matchesTotal: row.matchesTotal,
              lastActivityAt: activity.get(row.competitionId) ?? null,
              idleStrips: observedFor(seen, 'idle', row.competitionId),
              waitingMatches: observedFor(seen, 'wait', row.competitionId),
              formulaEnd: formulaEnds.get(row.competitionId),
              nextLater:
                nextRoundIsLater(f) ||
                (f.segment?.pools === false && day.date > localToday(new Date(now))),
            },
            now,
            threshold
          )
        : [];
    // Épreuve répartie : sa fin, estimée comme annoncée, est celle de sa dernière journée (§4)
    const last = lastDayOf(row.competitionId);
    const end = f.finished ? null : ((last?.ends ?? ends).get(row.competitionId) ?? null);
    const announcedEnd = (last?.announced ?? announcedEnds).get(row.competitionId) ?? null;
    const lateMinutes = eventLateMinutes(end, announcedEnd);
    return {
      ...row,
      estimatedEnd: end === null ? null : iso(end),
      announcedEnd,
      lateMinutes,
      status: timelineStatus(
        f.finished,
        blocks,
        lateMinutes !== null ? { minutes: lateMinutes, threshold: lateThreshold } : null
      ),
      blocks: blocks.map(b => ({
        kind: b.kind,
        since: iso(b.since),
        ...(b.strip !== undefined ? { strip: b.strip } : {}),
      })),
    };
  });

  return {
    day: { id: day.id, name: day.name, date: day.date, venueId: day.venueId ?? null },
    now: iso(now),
    blockedAlert,
    blockedMinutes,
    publishedVersion: published?.version ?? null,
    competitions,
    plan: planView(
      {
        ...plan,
        // Fin d'une épreuve répartie : celle de sa dernière journée (§4), comme la ligne
        events: plan.events.map(e => {
          const last = lastDayOf(e.eventId);
          return last ? { ...e, end: last.ends.get(e.eventId) ?? null } : e;
        }),
      },
      restMinutes,
      day.stripCount ?? 0,
      windows,
      published
    ),
    resources: readDayResources(ctx, dayId, now, windows, fencing),
  };
}

/** Brouillon du plan d'une journée (docs/adr/0079) : même appel du planificateur que l'onglet */
export function dayDraft(ctx: CommandContext, day: StoredDay, now: number) {
  const { dayFacts } = readDayFacts(ctx, day, now);
  return dayPlanOf(dayFacts).plan;
}

/**
 * Épreuves terminées d'une journée, anonymisées pour le rejeu (#2705) : mêmes faits que l'onglet Salle,
 * fin de chaque match = sa première saisie au journal (score, décision ou forfait)
 */
export function dayReplayOf(ctx: CommandContext, day: StoredDay, now: number = Date.now()) {
  const { dayFacts } = readDayFacts(ctx, day, now);
  const times = new Map<string, number[]>();
  for (const { id } of dayFacts.competitions) {
    const comp = ctx.db.getCompetition(id);
    if (!comp) continue;
    const state = competitionState(readSession(ctx, id), comp, teamsState(ctx, comp));
    const blocks = blockMatchIdsOf(id, {
      pools: (state?.pools ?? []) as ScheduleMatches['pools'],
      tableau: (state?.tableauMatches ?? []) as ScheduleMatches['tableau'],
    });
    const endAt = new Map<string, number>();
    const settling = ['ScoreRecorded', 'TableauMatchDecided', 'FencerWithdrawn'];
    for (const e of ctx.db.eventLog.getByTypes(id, settling)) {
      const p = e.payload as { matchId?: unknown; forfeitedMatchIds?: unknown };
      // Retrait : ses matchs réglés par forfait n'ont pas de saisie
      const settled = Array.isArray(p.forfeitedMatchIds) ? p.forfeitedMatchIds : [p.matchId];
      const at = Date.parse(e.at);
      if (!Number.isFinite(at)) continue;
      for (const m of settled) if (typeof m === 'string' && !endAt.has(m)) endAt.set(m, at);
    }
    for (const [blockId, ids] of blocks)
      times.set(
        blockId,
        ids.flatMap(m => endAt.get(m) ?? [])
      );
  }
  return buildReplayDay(dayFacts, times);
}

/** Plan servi par la requête : instants ISO, pistes et leurs fenêtres (docs/adr/0069 §2) */
function planView(
  plan: DayPlanView,
  restMinutes: number,
  stripCount: number,
  windows: ReadonlyArray<DayUnavailability>,
  published: PublishedDayPlan | null
): DayTimelinePlan {
  const announced = new Map((published?.blocks ?? []).map(b => [b.id, b]));
  const at = (t: number | null) => (t === null || !Number.isFinite(t) ? null : iso(t));
  return {
    restMinutes,
    stripCount,
    stripWindows: windows
      .filter(w => w.resource === 'strip' && w.strip !== null)
      .map(w => ({
        id: w.id,
        strip: w.strip as number,
        start: w.start,
        end: w.end,
        reason: w.reason,
      })),
    blocks: plan.blocks.map(b => ({
      id: b.id,
      competitionId: b.eventId,
      kind: b.kind,
      index: b.index,
      matches: b.matches,
      strips: [...b.strips],
      start: iso(b.start),
      end: iso(b.end),
      fixed: b.fixed,
      pinned: !!b.pinned,
      announcedStart: announced.get(b.id)?.start ?? null,
      announcedEnd: announced.get(b.id)?.end ?? null,
      lateMinutes: blockLateMinutes(b, announced.get(b.id)),
    })),
    events: plan.events.map(e => ({
      competitionId: e.eventId,
      start: at(e.start),
      poolsEnd: at(e.poolsEnd),
      tableauStart: at(e.tableauStart),
      finalAt: at(e.finalAt),
      end: at(e.end),
    })),
    alerts: plan.alerts.map(a =>
      a.type === 'referees_short'
        ? {
            type: a.type,
            competitionId: a.eventId,
            blockId: a.blockId,
            weapon: a.weapon,
            needed: a.needed,
            available: a.available,
            from: iso(a.from),
            to: iso(a.to),
          }
        : a.type === 'fencer_overlap'
          ? {
              type: a.type,
              competitionId: a.eventIds[0],
              otherCompetitionId: a.eventIds[1],
              blockId: a.blockIds[0],
              otherBlockId: a.blockIds[1],
              name: a.name,
              certain: a.certain,
              at: iso(a.at),
            }
          : a.type === 'referee_fencing'
            ? {
                type: a.type,
                competitionId: a.eventId,
                blockId: a.blockId,
                name: a.name,
                certain: a.certain,
                at: iso(a.at),
              }
            : a.type === 'pin_shifted'
              ? {
                  type: a.type,
                  competitionId: a.eventId,
                  blockId: a.blockId,
                  requested: iso(a.requested),
                  start: iso(a.start),
                  cause: a.cause,
                }
              : { type: a.type, competitionId: a.eventId, blockId: a.blockId }
    ),
    refereeLoad: plan.refereeLoad.map(l => ({ ...l, from: iso(l.from), to: iso(l.to) })),
  };
}

/** Date locale AAAA-MM-JJ */
function localDate(d: Date): string {
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Heure prévue de chaque match d'une épreuve (getMatchSchedule, docs/adr/0070) : plan de sa
 * journée par le même chemin que getDayTimeline, puis heures déduites des blocs. Épreuve hors
 * journée : aucune heure.
 */
export function getMatchSchedule(
  ctx: CommandContext,
  competitionId: string,
  now: number = Date.now()
): MatchSchedule {
  const { db } = ctx;
  const comp = db.getCompetition(competitionId);
  if (!comp) throw new CommandError('competition_not_found', 'Épreuve introuvable');
  const dayId = db.eventDays.getCurrentDayId(competitionId);
  const day = dayId ? db.eventDays.getDay(dayId) : null;
  if (!day) return { dayId: null, now: iso(now), matches: {} };
  const { dayFacts } = readDayFacts(ctx, day, now);
  const state = competitionState(readSession(ctx, competitionId), comp, teamsState(ctx, comp));
  const { times } = matchScheduleOf(dayFacts, competitionId, {
    pools: (state?.pools ?? []) as ScheduleMatches['pools'],
    tableau: (state?.tableauMatches ?? []) as ScheduleMatches['tableau'],
  });
  const matches: Record<string, string> = {};
  for (const [id, t] of times) matches[id] = iso(t);
  return { dayId: day.id, now: iso(now), matches };
}

/**
 * Arbitres qui tirent dans la journée de l'épreuve (docs/adr/0071 §4), par le même chemin que
 * getDayTimeline : clé = arbitre de l'épreuve (comme listRefereeAbsences), créneaux de tireur.
 * Vide hors journée.
 */
export function refereeFencingOf(
  ctx: CommandContext,
  competitionId: string,
  now: number = Date.now()
): Record<string, RefereeFencing[]> {
  const { db } = ctx;
  const dayId = db.eventDays.getCurrentDayId(competitionId);
  const day = dayId ? db.eventDays.getDay(dayId) : null;
  if (!day) return {};
  const { dayFacts } = readDayFacts(ctx, day, now);
  if (!dayFacts.refereePeople?.length) return {};
  const { fencing } = dayPlanOf(dayFacts);
  if (fencing.length === 0) return {};
  const out: Record<string, RefereeFencing[]> = {};
  for (const [refereeId, dayRefereeId] of Object.entries(
    db.eventDays.getLinks({ competitionId })
  )) {
    const own = fencing.filter(f => f.refereeId === dayRefereeId);
    if (own.length) out[refereeId] = own;
  }
  return out;
}
