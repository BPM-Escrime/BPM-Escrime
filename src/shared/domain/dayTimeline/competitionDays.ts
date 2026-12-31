/**
 * BPM - Escrime - Épreuve répartie sur plusieurs journées (docs/adr/0119, #2703) : coupure avant
 * un tour de tableau (`T<taille>`), tours joués chaque journée, journée du jour, contrôles.
 * Règles pures (docs/adr/0002) : la date du jour est injectée.
 * Licensed under GPL-3.0
 */

/** Journée suivante d'une épreuve : premier tour joué, heure de reprise (HH:MM) au plus tôt */
export interface DaySplit {
  eventDayId: string;
  fromRound: string;
  scratchAt: string | null;
}

/** Journée portant l'épreuve, avec sa date (AAAA-MM-JJ) */
export interface CompetitionDay {
  eventDayId: string;
  date: string;
}

/** Tours joués une journée : poules ou non, tailles de tableau dans ]untilSize, fromSize] */
export interface DaySegment {
  pools: boolean;
  fromSize: number | null;
  untilSize: number | null;
  scratchAt: string | null;
}

export const MAX_TABLEAU_SIZE = 512;

/** `T16` → 16 ; null si ce n'est pas un tour de tableau */
export function roundSize(round: string): number | null {
  const m = /^T(\d+)$/.exec(round);
  const size = m ? Number(m[1]) : 0;
  return size >= 2 && size <= MAX_TABLEAU_SIZE && (size & (size - 1)) === 0 ? size : null;
}

const sizeOf = (s: DaySplit): number => roundSize(s.fromRound) ?? 0;

/** Coupures dans l'ordre de jeu : du plus grand tour au plus petit */
export const orderedSplits = (splits: ReadonlyArray<DaySplit>): DaySplit[] =>
  [...splits].sort((a, b) => sizeOf(b) - sizeOf(a));

/** Tours d'une journée ; null : la journée ne porte pas l'épreuve */
export function daySegment(
  firstDayId: string,
  splits: ReadonlyArray<DaySplit>,
  dayId: string
): DaySegment | null {
  const sorted = orderedSplits(splits);
  const index = sorted.findIndex(s => s.eventDayId === dayId);
  if (index < 0 && dayId !== firstDayId) return null;
  const own = index >= 0 ? sorted[index] : null;
  const next = sorted[index + 1];
  return {
    pools: own === null,
    fromSize: own ? sizeOf(own) : null,
    untilSize: next ? sizeOf(next) : null,
    scratchAt: own?.scratchAt ?? null,
  };
}

/** Le tour de tableau de cette taille se joue-t-il dans ce segment ? */
export const playsRound = (segment: DaySegment, size: number): boolean =>
  (segment.fromSize === null || size <= segment.fromSize) &&
  (segment.untilSize === null || size > segment.untilSize);

/** Journée du jour parmi celles de l'épreuve, sinon la première (§5, §10) */
export function currentDayId(
  firstDayId: string,
  days: ReadonlyArray<CompetitionDay>,
  today: string
): string {
  return days.find(d => d.date === today)?.eventDayId ?? firstDayId;
}

/** Arrêt de tous les tableaux de la formule ; null si l'un d'eux va jusqu'à la finale */
export function formulaStopAt(
  phases: ReadonlyArray<{ kind: string; stopAt?: number }> | undefined
): number | null {
  const stops = (phases ?? []).filter(p => p.kind === 'tableau').map(p => p.stopAt ?? 0);
  return stops.length ? Math.min(...stops) || null : null;
}

/** Tours du tableau commencés : un match réglé, en cours ou avec une touche (§7) */
export function startedRoundSizes(
  matches: ReadonlyArray<{
    round?: number;
    isBye?: boolean;
    winner?: unknown;
    status?: unknown;
    scoreA?: number | null;
    scoreB?: number | null;
  }>
): number[] {
  const sizes = new Set<number>();
  for (const m of matches) {
    if (m.round == null || m.isBye) continue;
    if (m.winner || m.status === 'in_progress' || (m.scoreA ?? 0) + (m.scoreB ?? 0) > 0)
      sizes.add(m.round === 3 ? 2 : m.round);
  }
  return [...sizes];
}

export type DaySplitError = 'round_unknown' | 'dates' | 'round_started';

export interface DaySplitCheck {
  firstDay: CompetitionDay;
  /** Journées connues du poste */
  days: ReadonlyArray<CompetitionDay>;
  previous: ReadonlyArray<DaySplit>;
  next: ReadonlyArray<DaySplit>;
  /** La formule a un tableau */
  tableau: boolean;
  /** Tableau arrêté (`stopAt`) : les tours de cette taille et au-dessous ne se jouent pas */
  stopAt?: number | null;
  /** Taille du premier tour du tableau construit ; null : pas encore construit */
  builtSize: number | null;
  /** Tailles des tours dont un match est réglé */
  startedSizes: ReadonlyArray<number>;
}

/** Refus d'une nouvelle répartition (§7) ; null : acceptée */
export function daySplitError(c: DaySplitCheck): DaySplitError | null {
  const sizes = c.next.map(s => roundSize(s.fromRound));
  if (c.next.length > 0 && !c.tableau) return 'round_unknown';
  if (
    sizes.some(s => s === null || s <= (c.stopAt ?? 0) || (c.builtSize !== null && s > c.builtSize))
  )
    return 'round_unknown';
  if (new Set(sizes).size !== sizes.length) return 'round_unknown';
  // Journées distinctes, dates croissantes dans l'ordre des tours
  const dates = [c.firstDay.date];
  const seen = new Set([c.firstDay.eventDayId]);
  for (const s of orderedSplits(c.next)) {
    const day = c.days.find(d => d.eventDayId === s.eventDayId);
    if (!day || seen.has(s.eventDayId) || !(day.date > dates[dates.length - 1])) return 'dates';
    seen.add(s.eventDayId);
    dates.push(day.date);
  }
  const dayOfRound = (splits: ReadonlyArray<DaySplit>, size: number): string =>
    [...orderedSplits(splits)].reverse().find(s => size <= sizeOf(s))?.eventDayId ??
    c.firstDay.eventDayId;
  const moved = c.startedSizes.some(
    size => dayOfRound(c.previous, size) !== dayOfRound(c.next, size)
  );
  return moved ? 'round_started' : null;
}
