/**
 * BPM - Escrime - État temporel d'une journée : onglet Salle (#2706, docs/adr/0067)
 * Lit les faits (état projeté des épreuves, journal, pistes et arènes de la journée, réglages du
 * poste) et les confie au domaine (shared/domain/dayTimeline) : fin estimée par le planificateur
 * recalé, pastille rouge « blocage ». Lecture seule : ni journal, ni table.
 * Licensed under GPL-3.0
 */
import type { DatabaseManager } from '../../../database';
import { FencerStatus, type Fencer } from '../../../shared/types';
import type { DayTimeline, DayTimelineRow, StripRule } from '../../../shared/types/eventDay';
import {
  announcedStart,
  blockSignals,
  blockedThresholdMinutes,
  estimatedEnds,
  isTableauDone,
  localTimeAt,
  minutesToMs,
  timelineStatus,
  trackFirstSeen,
  type CompetitionFacts,
  type PoolFact,
  type TableauRoundFact,
} from '../../../shared/domain/dayTimeline/dayTimeline';
import { DEFAULT_POOL_SIZE } from '../../../shared/domain/planning/dayPlanner';
import { durationSources, weaponCode } from '../../../shared/domain/durations/matchDurations';
import { competitionProgressOf } from '../../../shared/domain/progress/competitionProgress';
import { isPoolMatchSettled } from '../../../shared/domain/pools/poolCompletion';
import {
  countRoundProgress,
  type TableauBoutLike,
} from '../../../shared/domain/tableau/tableauBouts';
import { CommandError, type CommandContext } from './context';
import { competitionState } from './competitionState';
import { progressInputOf } from './competitionProgress';
import { readSession } from './sessionView';
import { teamsState } from './teams';

type PoolMatchLike = Parameters<typeof isPoolMatchSettled>[0];
type PoolLike = { number?: number; fencers?: unknown[]; matches?: PoolMatchLike[]; strip?: number };

/** Premières observations des attentes, par base ouverte et par journée (ADR-0067 §4) */
const firstSeen = new WeakMap<DatabaseManager, Map<string, Map<string, number>>>();

const ms = (iso: string | null | undefined): number | null => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : null;
};
const iso = (t: number): string => new Date(t).toISOString();

/** Effectif : pointés s'il y en a au moins deux, sinon inscrits (hors forfaits, exclus, abandons) */
function fencerCount(list: Array<Pick<Fencer, 'status'>>): number {
  const out = new Set<string>([
    FencerStatus.FORFAIT,
    FencerStatus.EXCLUDED,
    FencerStatus.ABANDONED,
  ]);
  const active = list.filter(f => !out.has(f.status));
  const checked = active.filter(f => f.status !== FencerStatus.NOT_CHECKED_IN);
  return checked.length >= 2 ? checked.length : active.length;
}

function poolFactsOf(pools: PoolLike[]): PoolFact[] {
  return pools.map((p, i) => {
    const matches = p.matches ?? [];
    return {
      number: p.number ?? i + 1,
      size: p.fencers?.length ?? 0,
      entered: matches.filter(isPoolMatchSettled).length,
      total: matches.length,
      strip: typeof p.strip === 'number' && p.strip > 0 ? p.strip : null,
    };
  });
}

/** Tours du tableau principal ; la petite finale (3) compte avec la finale (2) */
function tableauFactsOf(matches: TableauBoutLike[]): TableauRoundFact[] {
  const sizes = new Set<number>();
  for (const m of matches) if (m.round != null) sizes.add(m.round === 3 ? 2 : m.round);
  return [...sizes].map(size => {
    const c = countRoundProgress(matches, size);
    const third = size === 2 ? countRoundProgress(matches, 3) : { done: 0, total: 0 };
    return { size, entered: c.done + third.done, total: c.total + third.total };
  });
}

function lastActivity(db: DatabaseManager, competitionId: string): number | null {
  const times = [
    ms(db.eventLog.getLastEventAt(competitionId)),
    ms(db.getSessionUpdatedAt(competitionId)),
  ];
  const known = times.filter((t): t is number => t !== null);
  return known.length > 0 ? Math.max(...known) : null;
}

/** Arbitres de la journée par code arme (armes sans arbitre : pas de limite) */
function refereesByWeapon(db: DatabaseManager, dayId: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of db.eventDays.listReferees(dayId)) {
    for (const w of new Set((r.weapons ?? []).map(x => weaponCode(String(x))))) {
      out[w] = (out[w] ?? 0) + 1;
    }
  }
  return out;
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
  let durations;
  try {
    durations = durationSources(db.settings.getSetting('matchDurations'));
  } catch {
    durations = undefined;
  }

  const rows: Array<Omit<DayTimelineRow, 'estimatedEnd' | 'status' | 'blocks'>> = [];
  const facts: CompetitionFacts[] = [];
  const activity = new Map<string, number | null>();
  day.competitionIds.forEach((id, order) => {
    const comp = db.getCompetition(id);
    if (!comp) return;
    const state = competitionState(readSession(ctx, id), comp, teamsState(ctx, comp));
    const progress = competitionProgressOf(progressInputOf(state));
    const finished =
      progress.phase.kind === 'finished' ||
      isTableauDone(progress.phase, progress.matchesEntered, progress.matchesTotal);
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
    facts.push({
      id,
      weapon: String(comp.weapon ?? ''),
      gender: comp.gender != null ? String(comp.gender) : undefined,
      category: comp.category != null ? String(comp.category) : undefined,
      fencers: fencerCount(db.getFencersByCompetition(id)),
      team: !!comp.isTeamEvent,
      scratchAt: localTimeAt(dateIso || day.date, start),
      order,
      pools: (comp.settings?.poolRounds ?? 1) > 0,
      poolSize: comp.settings?.poolSizeMax ?? DEFAULT_POOL_SIZE,
      poolMaxScore: comp.settings?.defaultPoolMaxScore ?? 5,
      tableau: comp.settings?.hasDirectElimination !== false,
      tableauMaxScore: comp.settings?.defaultTableMaxScore ?? 15,
      poolFacts: poolFactsOf((state?.pools ?? []) as PoolLike[]),
      tableauFacts: tableauFactsOf((state?.tableauMatches ?? []) as TableauBoutLike[]),
      lastActivityAt: last,
      finished,
    });
  });

  const ends = estimatedEnds({
    competitions: facts,
    stripCount: day.stripCount ?? 0,
    stripRules: db.stripRules.getStripRules(dayId) as Record<number, StripRule>,
    referees: refereesByWeapon(db, dayId),
    durations,
    now,
  });

  // Saisie distante : pistes libres avec travail en attente, matchs chargés sans touche
  const keys: string[] = [];
  if (blockedAlert && ctx.station) {
    for (const s of ctx.station.dayStrips.board(dayId)?.strips ?? []) {
      if (s.competitionId !== null) continue;
      for (const c of new Set(s.candidates.map(x => x.competitionId)))
        keys.push(`idle|${c}|${s.strip}`);
    }
    for (const a of ctx.station.dayStrips.arenas(dayId)) {
      if (a.status === 'ready' && a.matchId && !a.touched)
        keys.push(`wait|${a.competitionId}|${a.strip}|${a.matchId}`);
    }
  }
  let byDay = firstSeen.get(db);
  if (!byDay) firstSeen.set(db, (byDay = new Map()));
  const seen = trackFirstSeen(byDay.get(dayId) ?? new Map(), keys, now);
  byDay.set(dayId, seen);

  const threshold = minutesToMs(blockedMinutes);
  const competitions: DayTimelineRow[] = rows.map((row, i) => {
    const f = facts[i];
    const own = (kind: string) =>
      [...seen]
        .map(([key, since]) => ({ parts: key.split('|'), since }))
        .filter(({ parts }) => parts[0] === kind && parts[1] === row.competitionId)
        .map(({ parts, since }) => ({ strip: Number(parts[2]), since }));
    const blocks =
      blockedAlert && !f.finished
        ? blockSignals(
            {
              phase: row.phase,
              matchesEntered: row.matchesEntered,
              matchesTotal: row.matchesTotal,
              lastActivityAt: activity.get(row.competitionId) ?? null,
              idleStrips: own('idle'),
              waitingMatches: own('wait'),
            },
            now,
            threshold
          )
        : [];
    const end = f.finished ? null : (ends.get(row.competitionId) ?? null);
    return {
      ...row,
      estimatedEnd: end === null ? null : iso(end),
      status: timelineStatus(f.finished, blocks),
      blocks: blocks.map(b => ({
        kind: b.kind,
        since: iso(b.since),
        ...(b.strip !== undefined ? { strip: b.strip } : {}),
      })),
    };
  });

  return {
    day: { id: day.id, name: day.name, date: day.date },
    now: iso(now),
    blockedAlert,
    blockedMinutes,
    competitions,
  };
}

/** Date locale AAAA-MM-JJ */
function localDate(d: Date): string {
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
