/**
 * BPM - Escrime - Rejeu d'une journée réelle (#2705) : une journée terminée, anonymisée (aucun
 * nom, club ni licence ; épreuves renommées e1…, date ramenée au 2000-01-01), rejouée par
 * `dayPlanOf` (sans tireurs communs, arbitres qui tirent ni blocs déplacés). Écart entre le plan proposé (au scratch, puis recalé
 * 1 h, 2 h, 4 h avant la fin) et les heures réelles. Fonctions pures.
 * Licensed under GPL-3.0
 */
import type { StripRule } from '../../types/eventDay';
import type { Interval } from '../availability/availability';
import type { DurationSources } from '../durations/matchDurations';
import type { RefereeAbsence } from '../planning/dayPlanner';
import { unitMs } from '../planning/unitDuration';
import { dayPlanOf, plannerEventOf, type CompetitionFacts, type DayFacts } from './dayTimeline';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Jour fictif des journées anonymisées : l'heure de la journée est gardée, pas la date */
export const REPLAY_BASE = Date.UTC(2000, 0, 1);
export const REPLAY_HORIZONS_HOURS = [1, 2, 4];

/** Bloc joué : fin de chaque match (ms), dans l'ordre */
export interface ReplayPool {
  number: number;
  size: number;
  strips: number[];
  times: number[];
}

export interface ReplayRound {
  size: number;
  times: number[];
}

export type ReplayEvent = Pick<
  CompetitionFacts,
  | 'id'
  | 'weapon'
  | 'gender'
  | 'category'
  | 'fencers'
  | 'order'
  | 'pools'
  | 'poolSize'
  | 'stripsPerPool'
  | 'poolMaxScore'
  | 'tableau'
  | 'tableauMaxScore'
  | 'closedStrips'
> & { scratchAt: number; poolRounds: ReplayPool[]; tableauRounds: ReplayRound[] };

export interface ReplayDay {
  version: 1;
  stripCount: number;
  stripRules?: Record<number, StripRule>;
  referees?: Record<string, number>;
  stripWindows?: Record<number, Interval[]>;
  refereeAbsences?: RefereeAbsence[];
  durations?: DurationSources;
  restMs?: number;
  events: ReplayEvent[];
}

/** Fin de match (ms) par bloc du plan (`<épreuve>:pool:<n>`, `<épreuve>:T<taille>`) */
export type BlockTimes = ReadonlyMap<string, ReadonlyArray<number>>;

/**
 * Journée anonymisée depuis les faits lus par le moteur. Épreuves non terminées, par équipes ou
 * sans aucune fin de match : écartées. Aucune épreuve gardée : ni fenêtre ni absence (datées).
 */
export function buildReplayDay(day: DayFacts, times: BlockTimes): ReplayDay {
  const first = Math.min(...[...times.values()].flat(), Infinity);
  const shift = Number.isFinite(first) ? REPLAY_BASE - Math.floor(first / DAY) * DAY : 0;
  const at = (t: number) => t + shift;
  const slot = (w: Interval): Interval => ({ start: at(w.start), end: at(w.end) });
  const sorted = (id: string) => [...(times.get(id) ?? [])].sort((a, b) => a - b).map(at);

  const played = day.competitions.filter(
    c =>
      c.finished &&
      !c.team &&
      [...times].some(([id, list]) => id.startsWith(`${c.id}:`) && list.length > 0)
  );
  const alias = new Map(played.map((c, i) => [c.id, `e${i + 1}`]));
  const events = played.map((c, i): ReplayEvent => {
    const pools = [...c.poolFacts].sort((a, b) => a.number - b.number);
    const poolRounds = pools.map((p, k) => ({
      number: k + 1,
      size: p.size,
      strips: p.strips && p.strips.length > 1 ? [...p.strips] : p.strip ? [p.strip] : [],
      times: sorted(`${c.id}:pool:${k + 1}`),
    }));
    const rounds = c.tableauFacts
      .map(r => ({ size: r.size, times: sorted(`${c.id}:T${r.size}`) }))
      .sort((a, b) => b.size - a.size);
    const all = [...poolRounds, ...rounds].flatMap(b => b.times);
    return {
      id: `e${i + 1}`,
      weapon: c.weapon,
      gender: c.gender,
      category: c.category,
      fencers: c.fencers,
      order: c.order,
      pools: c.pools,
      poolSize: c.poolSize,
      stripsPerPool: c.stripsPerPool,
      poolMaxScore: c.poolMaxScore,
      tableau: c.tableau,
      tableauMaxScore: c.tableauMaxScore,
      closedStrips: c.closedStrips,
      // Sans heure de scratch : le premier match terminé de l'épreuve
      scratchAt: c.scratchAt !== null ? at(c.scratchAt) : Math.min(...all),
      poolRounds,
      tableauRounds: rounds,
    };
  });

  const stripRules = Object.fromEntries(
    Object.entries(day.stripRules ?? {}).map(([n, r]) => [
      n,
      {
        ...r,
        competitions: r.competitions && r.competitions.flatMap(id => alias.get(id) ?? []),
      },
    ])
  );
  return {
    version: 1,
    stripCount: day.stripCount,
    stripRules,
    referees: day.referees,
    // Sans épreuve gardée, pas de décalage connu : ces dates resteraient réelles
    stripWindows: Object.fromEntries(
      (events.length ? Object.entries(day.stripWindows ?? {}) : []).map(([n, list]) => [
        n,
        list.map(slot),
      ])
    ),
    refereeAbsences: (events.length ? (day.refereeAbsences ?? []) : []).map(a => ({
      weapon: a.weapon,
      ...slot(a),
    })),
    durations: day.durations,
    restMs: day.restMs,
    events,
  };
}

/** Faits de la journée tels qu'à l'instant `t` ; `scratch` : rien de tiré ni de saisi */
export function replayFactsAt(replay: ReplayDay, t: number, scratch = false): DayFacts {
  const done = (list: number[]) => (scratch ? 0 : list.filter(x => x <= t).length);
  const competitions = replay.events.map((e): CompetitionFacts => {
    const { poolRounds, tableauRounds, ...facts } = e;
    const drawn = !scratch && t > e.scratchAt;
    const poolFacts = drawn
      ? poolRounds.map(p => ({
          number: p.number,
          size: p.size,
          entered: done(p.times),
          total: p.times.length,
          strip: p.strips[0] ?? null,
          ...(p.strips.length > 1 ? { strips: p.strips } : {}),
        }))
      : [];
    const poolsOver = drawn && poolRounds.every(p => done(p.times) >= p.times.length);
    const tableauFacts = poolsOver
      ? tableauRounds.map(r => ({ size: r.size, entered: done(r.times), total: r.times.length }))
      : [];
    const all = [...poolRounds, ...tableauRounds].flatMap(b => b.times);
    const past = scratch ? [] : all.filter(x => x <= t);
    return {
      ...facts,
      team: false,
      poolFacts,
      tableauFacts,
      lastActivityAt: past.length ? Math.max(...past) : null,
      finished: past.length === all.length,
    };
  });
  return { ...replay, competitions, now: t };
}

export interface ReplayErrors {
  /** Heure réelle de la dernière fin de match (ms) */
  actualEnd: number;
  /** Fin prévue moins fin réelle (minutes) au scratch ; null : pas de fin prévue */
  scratch: number | null;
  /** Même écart, plan recalé N heures avant la fin réelle ; null : avant le début */
  horizons: Array<{ hours: number; error: number | null }>;
}

export interface ReplayReport {
  events: Array<ReplayErrors & { id: string }>;
  day: ReplayErrors;
  /** Médiane de l'intervalle réel entre deux fins de match (ou vagues) / durée estimée */
  drift: { pool: number | null; tableau: number | null };
}

const median = (list: number[]): number | null => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

export function replayReport(replay: ReplayDay): ReplayReport {
  const actual = new Map(
    replay.events.map(e => [
      e.id,
      Math.max(...[...e.poolRounds, ...e.tableauRounds].flatMap(b => b.times)),
    ])
  );
  const start = Math.min(...replay.events.map(e => e.scratchAt));
  const dayEnd = Math.max(...actual.values());
  const atScratch = dayPlanOf(replayFactsAt(replay, start, true)).ends;
  /** Fins prévues recalées à `t` ; une épreuve terminée à `t` a sa fin réelle */
  const endsAt = (t: number) => {
    const ends = dayPlanOf(replayFactsAt(replay, t)).ends;
    return (id: string) => (actual.get(id)! <= t ? actual.get(id)! : (ends.get(id) ?? null));
  };
  const minutes = (planned: number | null, real: number) =>
    planned === null ? null : Math.round((planned - real) / 60_000);
  const errors = (
    actualEnd: number,
    scratch: number | null,
    at: (t: number) => number | null
  ): ReplayErrors => ({
    actualEnd,
    scratch: minutes(scratch, actualEnd),
    horizons: REPLAY_HORIZONS_HOURS.map(hours => {
      const t = actualEnd - hours * HOUR;
      return { hours, error: t > start ? minutes(at(t), actualEnd) : null };
    }),
  });
  const latest = (of: (id: string) => number | null) => {
    const ends = replay.events.map(e => of(e.id));
    return ends.includes(null) ? null : Math.max(...(ends as number[]));
  };

  const ratios = { pool: [] as number[], tableau: [] as number[] };
  const day = replayFactsAt(replay, start, true);
  replay.events.forEach((e, i) => {
    const planned = plannerEventOf(day.competitions[i], start);
    // Matchs joués par vagues de `width` : (vagues − 1) intervalles entre la première et la
    // dernière fin ; une seule vague ne dit rien de la durée
    const add = (kind: 'pool' | 'tableau', times: number[], width: number) => {
      const waves = Math.ceil(times.length / width);
      if (waves < 2) return;
      const real = (times[times.length - 1] - times[0]) / (waves - 1);
      ratios[kind].push(real / unitMs(planned, kind, replay.durations));
    };
    for (const p of e.poolRounds) add('pool', p.times, Math.max(1, p.strips.length));
    // Pistes d'un tour non enregistrées : min(matchs, pistes), comme le recalage (ADR-0067 §3)
    for (const r of e.tableauRounds)
      add('tableau', r.times, Math.max(1, Math.min(r.times.length, replay.stripCount)));
  });

  return {
    events: replay.events.map(e => ({
      id: e.id,
      ...errors(actual.get(e.id)!, atScratch.get(e.id) ?? null, t => endsAt(t)(e.id)),
    })),
    day: errors(
      dayEnd,
      latest(id => atScratch.get(id) ?? null),
      t => latest(endsAt(t))
    ),
    drift: { pool: median(ratios.pool), tableau: median(ratios.tableau) },
  };
}

/** Rapport lisible, une ligne par épreuve (écarts en minutes, prévu − réel) */
export function formatReplayReport(name: string, report: ReplayReport): string {
  const v = (x: number | null) => (x === null ? '—' : `${x > 0 ? '+' : ''}${x}`);
  const clock = (t: number) => new Date(t).toISOString().slice(11, 16);
  const line = (label: string, e: ReplayErrors) =>
    `${label} : fin ${clock(e.actualEnd)}, scratch ${v(e.scratch)}, ` +
    e.horizons.map(h => `${h.hours} h ${v(h.error)}`).join(', ');
  const ratio = (x: number | null) => (x === null ? '—' : x.toFixed(2));
  return [
    `# ${name}`,
    ...report.events.map(e => line(e.id, e)),
    line('journée', report.day),
    `dérive des durées (réel/estimé) : poules ${ratio(report.drift.pool)}, tableau ${ratio(report.drift.tableau)}`,
  ].join('\n');
}
