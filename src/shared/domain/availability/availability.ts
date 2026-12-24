/**
 * BPM - Escrime - Indisponibilités datées d'une journée (#2700, docs/adr/0068) : fenêtres
 * [début, fin[ des arbitres du groupe et des pistes de la salle. Une règle, trois lecteurs :
 * planificateur, affectation des arbitres, écran de la journée.
 *
 * Pur : heures en millisecondes ou ISO fournies par l'appelant, aucune horloge.
 * Licensed under GPL-3.0
 */
import type {
  DayUnavailability,
  DayUnavailabilityReason,
  DayUnavailabilityResource,
} from '../../types/eventDay';

/** Motifs d'une fenêtre d'arbitre ; pas de texte libre (aucune donnée personnelle) */
export const REFEREE_REASONS: readonly DayUnavailabilityReason[] = [
  'arrival',
  'departure',
  'break',
  'other',
];
/** Motifs d'une fenêtre de piste */
export const STRIP_REASONS: readonly DayUnavailabilityReason[] = [
  'warmup',
  'ceremony',
  'reserved',
  'other',
];

export type WindowLike = Pick<DayUnavailability, 'start' | 'end'>;

/** Intervalle [start, end[ en ms ; -Infinity / Infinity pour un bord ouvert */
export interface Interval {
  start: number;
  end: number;
}

const ms = (iso: string | null, open: number): number | null => {
  if (iso === null) return open;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
};

/** Intervalle d'une fenêtre ; null si une heure est illisible ou si la fenêtre est vide */
export function intervalOf(w: WindowLike): Interval | null {
  const start = ms(w.start, -Infinity);
  const end = ms(w.end, Infinity);
  if (start === null || end === null || end <= start) return null;
  return { start, end };
}

/** Intervalles des fenêtres lisibles, triés par début */
export function intervalsOf(windows: readonly WindowLike[]): Interval[] {
  return windows
    .map(intervalOf)
    .filter((i): i is Interval => i !== null)
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

/** Disponible sur [from, to[ : aucune fenêtre ne coupe l'intervalle (to = from : à l'instant from) */
export function isAvailable(windows: readonly WindowLike[], from: number, to: number): boolean {
  const end = Math.max(to, from + 1);
  return !intervalsOf(windows).some(i => i.start < end && i.end > from);
}

/**
 * Premier début ≥ from où la ressource reste disponible pendant `duration` ; Infinity si
 * jamais (fenêtre sans fin).
 */
export function nextAvailableStart(
  intervals: readonly Interval[],
  from: number,
  duration: number
): number {
  let t = from;
  const end = () => t + Math.max(1, duration);
  for (;;) {
    const cut = intervals.find(i => i.start < end() && i.end > t);
    if (!cut) return t;
    if (!Number.isFinite(cut.end)) return Infinity;
    t = cut.end;
  }
}

export type WindowError = 'reason' | 'range' | 'unbounded' | 'strip';

/**
 * Fenêtre refusée : motif d'une autre ressource, heure illisible ou fin ≤ début, fenêtre sans
 * aucun bord (arbitre ou piste absent toute la journée : retirer la ressource), piste hors de la
 * salle.
 */
export function windowError(
  w: {
    resource: DayUnavailabilityResource;
    reason: DayUnavailabilityReason;
    start: string | null;
    end: string | null;
    strip?: number | null;
  },
  stripCount?: number
): WindowError | null {
  const reasons = w.resource === 'referee' ? REFEREE_REASONS : STRIP_REASONS;
  if (!reasons.includes(w.reason)) return 'reason';
  if (w.start === null && w.end === null) return 'unbounded';
  if (!intervalOf(w)) return 'range';
  if (w.resource === 'strip') {
    const s = w.strip ?? 0;
    if (!Number.isInteger(s) || s < 1 || (stripCount !== undefined && s > stripCount))
      return 'strip';
  }
  return null;
}

/** Arrivée et départ d'un arbitre, lus sur ses fenêtres `arrival` / `departure` */
export function presenceOf(
  windows: ReadonlyArray<Pick<DayUnavailability, 'reason' | 'start' | 'end'>>
): {
  arrival: string | null;
  departure: string | null;
} {
  return {
    arrival: windows.find(w => w.reason === 'arrival')?.end ?? null,
    departure: windows.find(w => w.reason === 'departure')?.start ?? null,
  };
}

/** Présence refusée : heure illisible, arrivée au départ ou après */
export function presenceError(arrival: string | null, departure: string | null): 'range' | null {
  const a = arrival === null ? -Infinity : Date.parse(arrival);
  const d = departure === null ? Infinity : Date.parse(departure);
  if (Number.isNaN(a) || Number.isNaN(d)) return 'range';
  return a < d ? null : 'range';
}

/** Fenêtres d'arrivée et de départ d'une présence (remplacent les précédentes) */
export function presenceWindows(
  arrival: string | null,
  departure: string | null
): Array<Pick<DayUnavailability, 'reason' | 'start' | 'end'>> {
  const out: Array<Pick<DayUnavailability, 'reason' | 'start' | 'end'>> = [];
  if (arrival !== null) out.push({ reason: 'arrival', start: null, end: arrival });
  if (departure !== null) out.push({ reason: 'departure', start: departure, end: null });
  return out;
}

/**
 * Arbitres indisponibles sur un créneau [from, to[ (RG-A04, dure) : pas encore arrivés au début,
 * partis avant la fin estimée, en pause pendant le créneau.
 */
export function absentReferees(
  windowsByReferee: Readonly<Record<string, readonly WindowLike[]>>,
  from: number,
  to: number
): Set<string> {
  const out = new Set<string>();
  for (const [id, ws] of Object.entries(windowsByReferee)) {
    if (!isAvailable(ws, from, to)) out.add(id);
  }
  return out;
}

/** Durée estimée d'un créneau d'arbitrage : matchs × durée unitaire (match et changement, #1965) */
export function slotDurationMs(matches: number, unitMs: number): number {
  return Math.max(0, matches) * Math.max(0, unitMs);
}

// ── Saisie « HH:MM » sur la date de la journée (fuseau du poste) ───────────────

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Instant ISO d'un « HH:MM » à la date AAAA-MM-JJ de la journée, fuseau du poste ; null si invalide */
export function localInstant(dateIso: string, hhmm: string): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  const t = HHMM.exec(hhmm);
  if (!d || !t) return null;
  return new Date(
    Number(d[1]),
    Number(d[2]) - 1,
    Number(d[3]),
    Number(t[1]),
    Number(t[2])
  ).toISOString();
}

/** « HH:MM » d'un instant ISO dans le fuseau du poste ; null si absent ou illisible */
export function localHhmm(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Pauses repas d'un groupe dans la plage [start, end[ (#2712, docs/adr/0068 §6). Sans durée :
 * toute la plage pour chacun. Avec durée : créneaux consécutifs, attribués à tour de rôle dans
 * l'ordre reçu (la salle ne se vide pas). null si la plage est vide ou plus courte que la durée.
 */
export function planBreaks(
  count: number,
  start: number,
  end: number,
  duration?: number
): Interval[] | null {
  if (!(end > start)) return null;
  const length = duration ?? end - start;
  const waves = Math.floor((end - start) / length);
  if (!(length > 0) || waves < 1) return null;
  return Array.from({ length: count }, (_, i) => {
    const from = start + (i % waves) * length;
    return { start: from, end: from + length };
  });
}
