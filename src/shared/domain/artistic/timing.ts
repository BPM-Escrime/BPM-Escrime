/**
 * BPM - Escrime - Chronométrage d'une prestation laser (docs/adr/0088, 0087, #2313) : durée de
 * performance, temps d'opposition (respiration comprise), contrôles du règlement et propositions
 * de pénalité. Fonctions pures : l'heure est un paramètre (ADR-0002), jamais lue ici.
 * Une proposition n'est pas une décision : aucun point n'est déduit avant validation.
 * Licensed under GPL-3.0
 */
import type {
  CategoryTiming,
  PerformanceCategory,
  TimingRules,
  UnconfirmedRule,
} from './artistic.types';

export const TIME_MARK_KINDS = [
  'performance_start',
  'performance_end',
  'opposition_start',
  'opposition_stop',
] as const;
export type TimeMarkKind = (typeof TIME_MARK_KINDS)[number];

/** Relevé d'un chronométreur : instant (ms, horloge du moteur) et, pour une opposition, les combattants engagés. */
export interface TimeMark {
  readonly timekeeperId: string;
  readonly kind: TimeMarkKind;
  readonly at: number;
  readonly fighters?: number;
}

/** Temps saisis à la main (chronomètre à main) : retenus tels quels, sans respiration ajoutée. */
export interface TimeEntry {
  readonly timekeeperId: string;
  readonly durationMs: number;
  readonly oppositionMs: number;
}

/** Des temps saisis à la main sont recevables : l'opposition ne dépasse pas la durée. */
export const isValidTimeEntry = (entry: Omit<TimeEntry, 'timekeeperId'>): boolean =>
  entry.oppositionMs <= entry.durationMs;

export type TimekeeperState = 'idle' | 'running' | 'ended';

/** Le relevé suivant est-il permis pour ce chronométreur ? (début, fin, ouverture et fermeture d'opposition) */
export function canMark(marks: readonly TimeMark[], kind: TimeMarkKind): boolean {
  const started = marks.some(m => m.kind === 'performance_start');
  const ended = marks.some(m => m.kind === 'performance_end');
  const inOpposition = isInOpposition(marks);
  switch (kind) {
    case 'performance_start':
      return !started;
    case 'performance_end':
      return started && !ended && !inOpposition;
    case 'opposition_start':
      return started && !ended && !inOpposition;
    case 'opposition_stop':
      return started && !ended && inOpposition;
  }
}

function isInOpposition(marks: readonly TimeMark[]): boolean {
  let open = false;
  for (const m of marks) {
    if (m.kind === 'opposition_start') open = true;
    if (m.kind === 'opposition_stop') open = false;
  }
  return open;
}

export const timekeeperStateOf = (marks: readonly TimeMark[]): TimekeeperState =>
  marks.some(m => m.kind === 'performance_end')
    ? 'ended'
    : marks.some(m => m.kind === 'performance_start')
      ? 'running'
      : 'idle';

interface Interval {
  readonly from: number;
  readonly to: number;
}

function merge(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].filter(i => i.to > i.from).sort((a, b) => a.from - b.from);
  const out: Interval[] = [];
  for (const i of sorted) {
    const last = out[out.length - 1];
    if (last && i.from <= last.to)
      out[out.length - 1] = { from: last.from, to: Math.max(last.to, i.to) };
    else out.push({ ...i });
  }
  return out;
}

/**
 * Temps d'opposition retenu : chaque action d'opposition court de son début à sa fin plus la
 * respiration, bornée par la fin de performance (ou `now` tant qu'elle court). Les échanges de
 * moins de `minFighters` combattants ne comptent pas. Les recouvrements ne sont comptés qu'une fois.
 */
export function oppositionMs(
  marks: readonly TimeMark[],
  timing: Pick<TimingRules, 'breathingMs'>,
  category: Pick<CategoryTiming, 'minFighters'>,
  now: number
): number {
  const start = marks.find(m => m.kind === 'performance_start')?.at;
  if (start === undefined) return 0;
  const end = marks.find(m => m.kind === 'performance_end')?.at ?? now;
  const intervals: Interval[] = [];
  let open: TimeMark | null = null;
  const push = (from: TimeMark, stopAt: number | null) => {
    // Combattants non relevés : valable pour un duel ou un ensemble, jamais pour une bataille (≥ 3).
    if (
      (from.fighters ?? (category.minFighters <= 2 ? category.minFighters : 0)) <
      category.minFighters
    )
      return;
    const to = Math.min(end, stopAt === null ? end : stopAt + timing.breathingMs);
    intervals.push({ from: Math.max(start, from.at), to });
  };
  for (const m of marks) {
    if (m.kind === 'opposition_start') open = m;
    else if (m.kind === 'opposition_stop' && open) {
      push(open, m.at);
      open = null;
    }
  }
  if (open) push(open, null);
  return merge(intervals).reduce((sum, i) => sum + (i.to - i.from), 0);
}

export function durationMs(marks: readonly TimeMark[], now: number): number | null {
  const start = marks.find(m => m.kind === 'performance_start')?.at;
  if (start === undefined) return null;
  const end = marks.find(m => m.kind === 'performance_end')?.at ?? now;
  return Math.max(0, end - start);
}

export type TimingViolation =
  | { kind: 'duration_short'; deviationMs: number }
  | { kind: 'duration_long'; deviationMs: number }
  | { kind: 'opposition_low'; missingRatio: number };

export interface PenaltyProposal {
  /** Identifiant stable : une même proposition garde le même identifiant d'un calcul à l'autre. */
  readonly decisionId: string;
  readonly points: number;
  readonly violation: TimingViolation['kind'];
  /** Règlement générique : écart mesuré, dont le moteur tire le montant (docs/adr/0125). */
  readonly measure?: number;
}

export interface TimekeeperSheet {
  readonly timekeeperId: string;
  readonly state: TimekeeperState;
  /** Temps saisis à la main, sans relevé. */
  readonly manual: boolean;
  readonly startedAt: number | null;
  readonly endedAt: number | null;
  readonly inOpposition: boolean;
  readonly durationMs: number | null;
  readonly oppositionMs: number;
  readonly oppositionRatio: number | null;
  /** Contrôles faits seulement une fois la performance terminée. */
  readonly violations: readonly TimingViolation[];
  readonly proposals: readonly PenaltyProposal[];
}

/** Durée et opposition relevées ou saisies par un chronométreur, sans contrôle de règle. */
export function measuredSheetOf(
  timekeeperId: string,
  marks: readonly TimeMark[],
  rules: { readonly breathingMs: number; readonly minFighters: number },
  now: number,
  entry?: TimeEntry
): Omit<TimekeeperSheet, 'violations' | 'proposals'> {
  const duration = entry ? entry.durationMs : durationMs(marks, now);
  const opposition = entry ? entry.oppositionMs : oppositionMs(marks, rules, rules, now);
  return {
    timekeeperId,
    state: entry ? 'ended' : timekeeperStateOf(marks),
    manual: entry !== undefined,
    startedAt: marks.find(m => m.kind === 'performance_start')?.at ?? null,
    endedAt: marks.find(m => m.kind === 'performance_end')?.at ?? null,
    inOpposition: isInOpposition(marks),
    durationMs: duration,
    oppositionMs: opposition,
    oppositionRatio: duration && duration > 0 ? opposition / duration : null,
  };
}

/** Relevé d'un chronométreur, contrôles et propositions (sans effet sur la note). */
export function sheetOf(
  timekeeperId: string,
  marks: readonly TimeMark[],
  timing: TimingRules,
  category: PerformanceCategory,
  now: number,
  entry?: TimeEntry
): TimekeeperSheet {
  const rules = timing.categories[category];
  const { breathingMs } = timing;
  const { minFighters } = rules;
  const measured = measuredSheetOf(timekeeperId, marks, { breathingMs, minFighters }, now, entry);
  const { state, durationMs: duration, oppositionMs: opposition } = measured;
  const violations: TimingViolation[] = [];
  const proposals: PenaltyProposal[] = [];
  if (state === 'ended' && duration !== null) {
    if (duration < rules.minMs)
      violations.push({ kind: 'duration_short', deviationMs: rules.minMs - duration });
    if (duration > rules.maxMs)
      violations.push({ kind: 'duration_long', deviationMs: duration - rules.maxMs });
    if (
      rules.oppositionRatio !== null &&
      duration > 0 &&
      opposition < rules.oppositionRatio * duration
    ) {
      violations.push({
        kind: 'opposition_low',
        missingRatio: rules.oppositionRatio - opposition / duration,
      });
    }
    for (const v of violations) {
      // Arrondi à la tranche entière : lecture non confirmée du barème (TIMING_PENALTY_ROUNDING_UNCONFIRMED).
      const points =
        v.kind === 'opposition_low'
          ? Math.floor(v.missingRatio / timing.oppositionPenaltyStepRatio + 1e-9)
          : Math.floor(v.deviationMs / timing.durationPenaltyStepMs);
      proposals.push({ decisionId: `time:${v.kind}:${timekeeperId}`, points, violation: v.kind });
    }
  }
  return { ...measured, violations, proposals };
}

/** Écart entre les relevés terminés de plusieurs chronométreurs, pour que le DT tranche. */
export function divergenceOf(sheets: readonly TimekeeperSheet[]): {
  durationMs: number;
  oppositionMs: number;
} | null {
  const done = sheets.filter(s => s.state === 'ended' && s.durationMs !== null);
  if (done.length < 2) return null;
  const spread = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
  return {
    durationMs: spread(done.map(s => s.durationMs as number)),
    oppositionMs: spread(done.map(s => s.oppositionMs)),
  };
}

/**
 * Chronométrage réglementaire par profil (ADR-0087, amendé) : table distincte du profil, qui reste
 * figé. Laser : Livret 4, catégories (respiration 5 s, 60 % / 50 %) et pénalités ; le classique
 * n'en a pas.
 */
const LASER_TIMING: TimingRules = Object.freeze({
  breathingMs: 5000,
  categories: Object.freeze({
    duel: Object.freeze({ minMs: 120_000, maxMs: 240_000, oppositionRatio: 0.6, minFighters: 2 }),
    battle: Object.freeze({ minMs: 240_000, maxMs: 420_000, oppositionRatio: 0.5, minFighters: 3 }),
    ensemble: Object.freeze({
      minMs: 150_000,
      maxMs: 210_000,
      oppositionRatio: null,
      minFighters: 2,
    }),
  }),
  durationPenaltyStepMs: 10_000,
  oppositionPenaltyStepRatio: 0.05,
});

const TIMING_BY_PROFILE: Readonly<Record<string, TimingRules>> = Object.freeze({
  'laser-asl-ffe-2026-2027': LASER_TIMING,
});

/** Règles de chronométrage d'un profil ; null : aucun chronométrage. */
export const timingRulesOf = (profileId: string): TimingRules | null =>
  TIMING_BY_PROFILE[profileId] ?? null;

/**
 * Arrondi des pénalités de durée (1 point par 10 s) et d'opposition (1 point par 5 % manquants)
 * non confirmé par le référent : toute pénalité décidée depuis une proposition (identifiant
 * `time:…`) rend la note provisoire.
 */
export const TIMING_PENALTY_ROUNDING_UNCONFIRMED = true;
export const isTimingDecision = (decisionId: string): boolean => decisionId.startsWith('time:');
