/**
 * BPM - Escrime - Planning prévisionnel de la journée (#1958, lot 1) : moteur pur.
 * Licensed under GPL-3.0
 *
 * 1. Découpe chaque épreuve en blocs (une poule, ou un tour de tableau).
 * 2. Estime la durée de chaque bloc (durées de référence ajustées, #1965).
 * 3. Place les blocs sur les pistes par ordonnancement par liste : réservations (#1878),
 *    repos des tireurs entre deux tours, arbitres libres de l'arme.
 * 4. Lève les alertes (arbitres insuffisants, bloc sans piste autorisée).
 *
 * Indisponibilités datées (#2700, docs/adr/0068) : fenêtres de piste (`closed`), absences
 * d'arbitres (`refereeAbsences`) ; pistes hors service pour une épreuve (`closedStrips`).
 *
 * Pur : heures en millisecondes fournies par l'appelant (`now`, `scratchAt`), aucune horloge.
 * Recalage en direct : blocs commencés passés dans `fixed` (figés), durées mesurées dans
 * `measuredMs` ; seuls les blocs à venir bougent, jamais avant `now`.
 *
 * Blocs déplacés par le DT ou l'agent (`pinned`, docs/adr/0079 §4) : pistes imposées, début au
 * plus tôt ; leur créneau demandé est réservé aux autres blocs. Décalés si leurs pistes sont
 * prises : alerte `pin_shifted`, jamais d'échec.
 */
import type { StripRule } from '../../types/eventDay';
import { weaponCode, type DurationSources } from '../durations/matchDurations';
import { unitMs } from './unitDuration';
import { DEFAULT_STRIP_RULE, stripAllows } from './stripRules';
import { nextAvailableStart, type Interval } from '../availability/availability';
import { maxStripsForPool } from '../pools/splitPool';

export { unitMs };

const MIN = 60_000;
/** Repos minimal entre deux tours d'une même épreuve */
export const DEFAULT_REST_MS = 10 * MIN;
export const DEFAULT_POOL_SIZE = 7;

export interface PlannerEvent {
  id: string;
  title?: string;
  /** Code arme : E, F, S, L, C (libellé libre accepté) */
  weapon: string;
  gender?: string;
  category?: string;
  /** Effectif estimé (inscrits, puis pointés) */
  fencers: number;
  /** Heure de scratch (ms) : aucun bloc ne commence avant */
  scratchAt: number;
  /** Ordre de l'épreuve dans la journée (départage) */
  order?: number;
  /** false : pas de tour de poules */
  pools?: boolean;
  /** Tailles des poules ; sinon réparties depuis `poolSize` */
  poolSizes?: number[];
  /** Pistes de chaque poule tirée (poule dédoublée, docs/adr/0074), alignées sur `poolSizes` */
  poolStrips?: number[];
  /** Pistes par poule avant le tirage (formule, `stripsPerPool`) ; défaut 1 */
  stripsPerPool?: number;
  poolSize?: number;
  poolMaxScore?: number;
  /** false : pas de tableau */
  tableau?: boolean;
  /** Qualifiés pour le tableau ; défaut : tout l'effectif */
  qualifiers?: number;
  tableauMaxScore?: number;
  /** Épreuve répartie (docs/adr/0119) : premier tour de tableau joué ce jour, celui inclus */
  tableauFrom?: number;
  /** Épreuve répartie : tour de la journée suivante et au-delà, exclu */
  tableauUntil?: number;
  /** Pistes au plus par tour de tableau */
  tableauMaxStrips?: number;
  /** Durées réelles déjà mesurées (ms), les plus récentes en dernier */
  measuredMs?: Partial<Record<'pool' | 'tableau', number[]>>;
  /** Pistes hors service pour cette épreuve (setStripAvailability, ADR-0015) : rien à venir n'y est placé */
  closedStrips?: number[];
}

export interface PlannerStrip {
  number: number;
  rule?: StripRule;
  /** Fenêtres d'indisponibilité [start, end[ (ms) : rien n'y est placé (docs/adr/0068) */
  closed?: Interval[];
}

/** Arbitre absent sur [start, end[ (ms) : retiré de la capacité de l'arme (docs/adr/0068) */
export interface RefereeAbsence {
  weapon: string;
  start: number;
  end: number;
}

/** Bloc commencé ou terminé : figé à ses pistes et ses heures (fin estimée s'il est en cours). */
export interface FixedBlock {
  id: string;
  strips: number[];
  start: number;
  end: number;
  /** Arbitres occupés quand les pistes ne sont pas connues (tour commencé : une piste, un arbitre) */
  referees?: number;
}

/** Bloc déplacé (docs/adr/0079 §4) : pistes imposées, début au plus tôt (ms) */
export interface PinnedBlock {
  id: string;
  strips: number[];
  start: number;
}

/** Cause du décalage d'un bloc déplacé (docs/adr/0079 §8) */
export type PinShiftCause = 'strip_busy' | 'strip_closed' | 'rest' | 'past';

export interface PlannerInput {
  events: PlannerEvent[];
  strips: PlannerStrip[];
  /** Arbitres de la journée par code arme ; arme absente = pas de limite */
  referees?: Record<string, number>;
  /** Absences datées des arbitres (une entrée par arbitre, fenêtre et arme) */
  refereeAbsences?: RefereeAbsence[];
  restMs?: number;
  durations?: DurationSources;
  fixed?: FixedBlock[];
  /** Blocs déplacés (docs/adr/0079 §4) ; ignorés pour un bloc figé */
  pinned?: PinnedBlock[];
  /** Heure courante (ms) : aucun bloc à venir n'est placé avant */
  now?: number;
}

export type BlockKind = 'pool' | 'tableau';

export interface PlannedBlock {
  /** `<épreuve>:pool:<n>` ou `<épreuve>:T<taille>` */
  id: string;
  eventId: string;
  kind: BlockKind;
  /** Numéro de poule (1…) ou taille du tour de tableau (32, 16… 2 = finale) */
  index: number;
  /** Matchs réels (exempts exclus) */
  matches: number;
  strips: number[];
  start: number;
  end: number;
  fixed: boolean;
  /** Bloc déplacé (docs/adr/0079 §4), placé sur ses pistes imposées */
  pinned?: boolean;
  /** Bloc figé sans piste connue : arbitres qu'il occupe (FixedBlock.referees) */
  referees?: number;
}

export interface PlannedEvent {
  eventId: string;
  start: number | null;
  poolsEnd: number | null;
  tableauStart: number | null;
  /** Début de la finale */
  finalAt: number | null;
  end: number | null;
}

/**
 * Arbitres occupés par un bloc : un par piste ; sans piste connue, ceux déclarés, un au moins.
 * Seule règle, pour le planificateur et la charge des arbitres (ADR-0069 §3).
 */
export const occupiedBy = (b: { strips: ReadonlyArray<number>; referees?: number }): number =>
  b.strips.length > 0 ? b.strips.length : Math.max(1, b.referees ?? 1);

export type PlannerAlert =
  | {
      type: 'referees_short';
      weapon: string;
      /** Épreuve du bloc */
      eventId: string;
      blockId: string;
      /** Pistes voulues / arbitres libres de l'arme */
      needed: number;
      available: number;
      from: number;
      to: number;
    }
  | { type: 'no_strip'; eventId: string; blockId: string }
  | {
      /** Bloc déplacé placé plus tard que demandé (docs/adr/0079 §4) */
      type: 'pin_shifted';
      eventId: string;
      blockId: string;
      requested: number;
      start: number;
      cause: PinShiftCause;
    };

export interface DayPlan {
  blocks: PlannedBlock[];
  events: PlannedEvent[];
  alerts: PlannerAlert[];
}

interface Round {
  kind: BlockKind;
  /** Poules : une entrée par poule ; tableau : une seule entrée. `strips` : pistes d'une poule */
  parts: Array<{ id: string; index: number; matches: number; strips?: number }>;
  tableauSize: number | null;
}

/** Poules équilibrées : écart d'au plus un tireur. */
export function splitPools(fencers: number, poolSize = DEFAULT_POOL_SIZE): number[] {
  if (fencers < 2) return [];
  const count = Math.ceil(fencers / Math.max(2, poolSize));
  const base = Math.floor(fencers / count);
  const extra = fencers % count;
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Tours du tableau : taille et matchs réels (les exempts ne jouent pas le premier tour). */
export function tableauRounds(qualifiers: number): Array<{ size: number; matches: number }> {
  if (qualifiers < 2) return [];
  let size = 2;
  while (size < qualifiers) size *= 2;
  const rounds: Array<{ size: number; matches: number }> = [];
  rounds.push({ size, matches: qualifiers - size / 2 });
  for (let s = size / 2; s >= 2; s /= 2) rounds.push({ size: s, matches: s / 2 });
  return rounds;
}

function roundsOf(e: PlannerEvent): Round[] {
  const rounds: Round[] = [];
  if (e.pools !== false) {
    const sizes = e.poolSizes?.length ? e.poolSizes : splitPools(e.fencers, e.poolSize);
    if (sizes.length > 0) {
      rounds.push({
        kind: 'pool',
        tableauSize: null,
        parts: sizes.map((s, i) => ({
          id: `${e.id}:pool:${i + 1}`,
          index: i + 1,
          matches: (s * (s - 1)) / 2,
          // Poule dédoublée (docs/adr/0074 §6) : N pistes, au plus une par paire de tireurs
          strips: Math.min(
            maxStripsForPool(s),
            Math.max(1, Math.floor(e.poolStrips?.[i] ?? e.stripsPerPool ?? 1))
          ),
        })),
      });
    }
  }
  if (e.tableau !== false) {
    for (const r of tableauRounds(e.qualifiers ?? e.fencers)) {
      if (r.size > (e.tableauFrom ?? Infinity) || r.size <= (e.tableauUntil ?? 0)) continue;
      rounds.push({
        kind: 'tableau',
        tableauSize: r.size,
        parts: [{ id: `${e.id}:T${r.size}`, index: r.size, matches: r.matches }],
      });
    }
  }
  return rounds;
}

interface Busy {
  weapon: string;
  start: number;
  end: number;
  count: number;
}

/** Arbitres de l'arme occupés au plus fort sur [from, to). */
function peakLoad(busy: Busy[], weapon: string, from: number, to: number): number {
  const points: Array<[number, number]> = [];
  for (const b of busy) {
    if (b.weapon !== weapon || b.end <= from || b.start >= to) continue;
    points.push([Math.max(b.start, from), b.count], [b.end, -b.count]);
  }
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let load = 0;
  let peak = 0;
  for (const [, d] of points) {
    load += d;
    peak = Math.max(peak, load);
  }
  return peak;
}

/** Premier début ≥ start où `need` arbitres de l'arme restent libres pendant `duration`. */
function refereeStart(
  busy: Busy[],
  weapon: string,
  cap: number | undefined,
  start: number,
  duration: number,
  need: number
): number {
  if (cap === undefined || need > cap) return start;
  let t = start;
  for (;;) {
    if (peakLoad(busy, weapon, t, t + duration) + need <= cap) return t;
    const next = busy
      .filter(b => b.weapon === weapon && b.end > t && b.start < t + duration)
      .reduce((m, b) => Math.min(m, b.end), Infinity);
    if (!Number.isFinite(next)) return t;
    t = next;
  }
}

/** Planning de la journée : fonction pure, déterministe. */
export function planDay(input: PlannerInput): DayPlan {
  const rest = input.restMs ?? DEFAULT_REST_MS;
  const now = input.now ?? -Infinity;
  const fixedById = new Map((input.fixed ?? []).map(f => [f.id, f]));
  const stripFree = new Map<number, number>(input.strips.map(s => [s.number, -Infinity]));
  const ruleOf = new Map(input.strips.map(s => [s.number, s.rule ?? DEFAULT_STRIP_RULE]));
  const closedOf = new Map(
    input.strips.map(s => [s.number, [...(s.closed ?? [])].sort((a, b) => a.start - b.start)])
  );
  // Absences : un arbitre de moins pour l'arme sur la fenêtre
  const busy: Busy[] = (input.refereeAbsences ?? [])
    .filter(a => a.end > a.start)
    .map(a => ({ weapon: weaponCode(a.weapon), start: a.start, end: a.end, count: 1 }));
  const blocks: PlannedBlock[] = [];
  const alerts: PlannerAlert[] = [];

  const events = [...input.events].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.scratchAt - b.scratchAt
  );
  const state = events.map(e => ({
    e,
    weapon: weaponCode(e.weapon),
    rounds: roundsOf(e),
    next: 0,
    readyAt: e.scratchAt,
  }));

  // Blocs déplacés (docs/adr/0079 §4) : créneau demandé réservé sur leurs pistes aux autres blocs
  const pinById = new Map(
    (input.pinned ?? []).filter(p => !fixedById.has(p.id)).map(p => [p.id, p])
  );
  const reserved = new Map<number, Array<Interval & { id: string }>>();
  for (const st of state) {
    for (const r of st.rounds) {
      for (const p of r.parts) {
        const pin = pinById.get(p.id);
        if (!pin || pin.strips.length === 0) continue;
        const start = Math.max(pin.start, now);
        const end =
          start + Math.ceil(p.matches / pin.strips.length) * unitMs(st.e, r.kind, input.durations);
        for (const n of pin.strips)
          reserved.set(n, [...(reserved.get(n) ?? []), { start, end, id: p.id }]);
      }
    }
  }
  /** Fenêtres fermées d'une piste, plus les créneaux réservés aux autres blocs déplacés */
  const closedFor = (n: number, self: string): Interval[] => {
    const own = reserved.get(n)?.filter(x => x.id !== self) ?? [];
    const closed = closedOf.get(n) ?? [];
    return own.length ? [...closed, ...own].sort((a, b) => a.start - b.start) : closed;
  };

  // Occupation réelle de chaque piste : un bloc déplacé se place dans un trou libre, avant les
  // blocs placés plus tôt dans la liste mais plus tard dans le temps (son créneau leur est réservé)
  const occupied = new Map<number, Interval[]>();
  const occupy = (strips: readonly number[], start: number, end: number) => {
    for (const n of strips) occupied.set(n, [...(occupied.get(n) ?? []), { start, end }]);
  };

  // Blocs figés d'abord : ils occupent leurs pistes et leurs arbitres.
  for (const st of state) {
    for (const r of st.rounds) {
      for (const p of r.parts) {
        const f = fixedById.get(p.id);
        if (!f) continue;
        for (const s of f.strips) stripFree.set(s, Math.max(stripFree.get(s) ?? -Infinity, f.end));
        occupy(f.strips, f.start, f.end);
        busy.push({ weapon: st.weapon, start: f.start, end: f.end, count: occupiedBy(f) });
      }
    }
  }

  const push = (
    st: (typeof state)[number],
    p: Round['parts'][number],
    kind: BlockKind,
    b: Omit<PlannedBlock, 'id' | 'eventId' | 'kind' | 'index' | 'matches'>
  ) => {
    blocks.push({ id: p.id, eventId: st.e.id, kind, index: p.index, matches: p.matches, ...b });
    if (!b.fixed) occupy(b.strips, b.start, b.end);
    if (!b.fixed)
      busy.push({ weapon: st.weapon, start: b.start, end: b.end, count: b.strips.length });
  };

  for (;;) {
    // Épreuve dont le prochain tour peut commencer le plus tôt (ordonnancement par liste).
    const ready = state
      .filter(st => st.next < st.rounds.length)
      .sort((a, b) => a.readyAt - b.readyAt || (a.e.order ?? 0) - (b.e.order ?? 0));
    const st = ready[0];
    if (!st) break;
    const round = st.rounds[st.next++];
    const cap = input.referees?.[st.weapon];
    const unit = unitMs(st.e, round.kind, input.durations);
    const earliest = Math.max(st.readyAt, now);
    const closedForEvent = new Set(st.e.closedStrips ?? []);
    const eligible = [...stripFree.keys()].filter(
      n =>
        !closedForEvent.has(n) &&
        stripAllows(ruleOf.get(n) ?? DEFAULT_STRIP_RULE, {
          competitionId: st.e.id,
          kind: round.kind === 'pool' ? 'pool' : 'match',
          tableauSize: round.tableauSize,
        })
    );
    // Piste libre pendant `d` à partir de `from` : après son dernier bloc, hors de ses fenêtres et
    // des créneaux réservés aux blocs déplacés (sauf le sien)
    let self = '';
    const stripReady = (n: number, from: number, d: number) =>
      nextAvailableStart(closedFor(n, self), Math.max(from, stripFree.get(n) ?? -Infinity), d);
    // `count` pistes libres ensemble pendant `d`, au plus tôt à partir de `from`
    const pickStrips = (count: number, d: number, from: number) => {
      const ready = eligible
        .map(n => ({ n, t: stripReady(n, from, d) }))
        .filter(x => Number.isFinite(x.t))
        .sort((a, b) => a.t - b.t || a.n - b.n);
      if (ready.length < count) return null;
      const strips = ready.slice(0, count).map(x => x.n);
      let t = ready[count - 1].t;
      for (let i = 0; i < 100; i++) {
        const next = Math.max(...strips.map(n => stripReady(n, t, d)));
        if (!Number.isFinite(next)) return null;
        if (next === t) return { strips, start: t };
        t = next;
      }
      return { strips, start: t };
    };
    // `count` pistes consécutives libres ensemble pendant `d`, au plus tôt à partir de `from`
    const pickConsecutive = (count: number, d: number, from: number) => {
      const ok = new Set(eligible);
      let found: { strips: number[]; start: number } | null = null;
      for (const first of [...eligible].sort((a, b) => a - b)) {
        const strips = Array.from({ length: count }, (_, j) => first + j);
        if (!strips.every(n => ok.has(n))) continue;
        let t = Math.max(...strips.map(n => stripReady(n, from, d)));
        for (let i = 0; i < 100 && Number.isFinite(t); i++) {
          const next = Math.max(...strips.map(n => stripReady(n, t, d)));
          if (next === t) break;
          t = next;
        }
        if (Number.isFinite(t) && (!found || t < found.start)) found = { strips, start: t };
      }
      return found;
    };
    // Bloc déplacé : ses pistes, au plus tôt à l'heure demandée ; cause du décalage éventuel
    const placePinned = (
      pin: PinnedBlock,
      matches: number,
      unitDuration: number,
      readyAt: number
    ): { start: number; end: number; cause: PinShiftCause | null } | null => {
      const d = Math.ceil(matches / pin.strips.length) * unitDuration;
      let t = pin.start;
      let cause: PinShiftCause | null = null;
      if (now > t) [t, cause] = [now, 'past'];
      if (readyAt > t) [t, cause] = [readyAt, 'rest'];
      // Trou libre de chaque piste : fenêtres, créneaux des autres blocs déplacés, blocs placés
      const holeFrom = (n: number, from: number) =>
        nextAvailableStart(
          [...closedFor(n, self), ...(occupied.get(n) ?? [])].sort((a, b) => a.start - b.start),
          from,
          d
        );
      let start = t;
      for (let i = 0; i < 100 && Number.isFinite(start); i++) {
        const next = Math.max(...pin.strips.map(n => holeFrom(n, start)));
        if (next === start) break;
        start = next;
      }
      if (!Number.isFinite(start)) return null;
      if (start > t) {
        const closedOnly = Math.max(
          ...pin.strips.map(n => nextAvailableStart(closedOf.get(n) ?? [], t, d))
        );
        cause = closedOnly >= start ? 'strip_closed' : 'strip_busy';
      }
      return { start, end: start + d, cause };
    };
    let roundEnd = -Infinity;

    for (const p of round.parts) {
      const f = fixedById.get(p.id);
      if (f) {
        push(st, p, round.kind, {
          strips: [...f.strips],
          start: f.start,
          end: f.end,
          fixed: true,
          ...(f.referees !== undefined ? { referees: f.referees } : {}),
        });
        roundEnd = Math.max(roundEnd, f.end);
        continue;
      }
      self = p.id;
      const pin = pinById.get(p.id);
      if (pin && pin.strips.length > 0) {
        const placed = placePinned(pin, p.matches, unit, earliest);
        if (!placed) {
          alerts.push({ type: 'no_strip', eventId: st.e.id, blockId: p.id });
          continue;
        }
        const n = pin.strips.length;
        if (cap !== undefined && peakLoad(busy, st.weapon, placed.start, placed.end) + n > cap) {
          alerts.push({
            type: 'referees_short',
            weapon: st.weapon,
            eventId: st.e.id,
            blockId: p.id,
            needed: n,
            available: Math.max(0, cap - peakLoad(busy, st.weapon, placed.start, placed.end)),
            from: placed.start,
            to: placed.end,
          });
        }
        if (placed.cause)
          alerts.push({
            type: 'pin_shifted',
            eventId: st.e.id,
            blockId: p.id,
            requested: pin.start,
            start: placed.start,
            cause: placed.cause,
          });
        for (const s of pin.strips)
          stripFree.set(s, Math.max(stripFree.get(s) ?? -Infinity, placed.end));
        push(st, p, round.kind, {
          strips: [...pin.strips],
          start: placed.start,
          end: placed.end,
          fixed: false,
          pinned: true,
        });
        roundEnd = Math.max(roundEnd, placed.end);
        continue;
      }
      // Poule : ses pistes (une, ou N pour une poule dédoublée, docs/adr/0074 §6). Tableau : de 1
      // à N pistes, celui qui finit le plus tôt.
      const open = eligible.filter(n => Number.isFinite(stripReady(n, earliest, 1)));
      const minStrips = round.kind === 'pool' ? (p.strips ?? 1) : 1;
      const maxStrips =
        round.kind === 'pool'
          ? minStrips
          : Math.max(1, Math.min(p.matches, open.length, st.e.tableauMaxStrips ?? Infinity));
      // Poule dédoublée : pistes consécutives quand elles sont libres aussi tôt (ADR-0074 §6)
      const pick = (n: number, d: number, from: number) => {
        const any = pickStrips(n, d, from);
        if (round.kind !== 'pool' || n < 2 || !any) return any;
        const side = pickConsecutive(n, d, from);
        return side && side.start <= any.start ? side : any;
      };
      let best: { n: number; start: number; end: number; strips: number[] } | null = null;
      let bestFree: { n: number; start: number; end: number } | null = null;
      for (let n = minStrips; n <= maxStrips; n++) {
        const duration = Math.ceil(p.matches / n) * unit;
        const free = pick(n, duration, earliest);
        if (!free) continue;
        if (!bestFree || free.start + duration < bestFree.end)
          bestFree = { n, start: free.start, end: free.start + duration };
        // Poule dédoublée : ses N pistes même à court d'arbitres (alerte referees_short)
        if (cap !== undefined && n > Math.max(1, cap) && n > minStrips) continue;
        // Arbitres libres de l'arme, puis pistes encore libres à cette heure : jusqu'à accord
        let at = free;
        for (let i = 0; i < 100; i++) {
          const start = refereeStart(busy, st.weapon, cap, at.start, duration, n);
          if (start === at.start) break;
          const again = pick(n, duration, start);
          if (!again) break;
          at = again;
        }
        if (!best || at.start + duration < best.end)
          best = { n, start: at.start, end: at.start + duration, strips: at.strips };
      }
      if (!best || !bestFree) {
        alerts.push({ type: 'no_strip', eventId: st.e.id, blockId: p.id });
        continue;
      }
      const overloaded =
        cap !== undefined && peakLoad(busy, st.weapon, best.start, best.end) + best.n > cap;
      if (cap !== undefined && (best.end > bestFree.end || overloaded)) {
        alerts.push({
          type: 'referees_short',
          weapon: st.weapon,
          eventId: st.e.id,
          blockId: p.id,
          needed: bestFree.n,
          available: Math.max(0, cap - peakLoad(busy, st.weapon, best.start, best.end)),
          from: bestFree.start,
          to: best.end,
        });
      }
      for (const s of best.strips) stripFree.set(s, best.end);
      push(st, p, round.kind, {
        strips: best.strips,
        start: best.start,
        end: best.end,
        fixed: false,
      });
      roundEnd = Math.max(roundEnd, best.end);
    }

    if (Number.isFinite(roundEnd)) st.readyAt = roundEnd + rest;
  }

  return { blocks, events: events.map(e => summarize(e.id, blocks)), alerts };
}

function summarize(eventId: string, all: PlannedBlock[]): PlannedEvent {
  const own = all.filter(b => b.eventId === eventId);
  const pools = own.filter(b => b.kind === 'pool');
  const tableau = own.filter(b => b.kind === 'tableau');
  const min = (l: PlannedBlock[]) => (l.length ? Math.min(...l.map(b => b.start)) : null);
  const max = (l: PlannedBlock[]) => (l.length ? Math.max(...l.map(b => b.end)) : null);
  return {
    eventId,
    start: min(own),
    poolsEnd: max(pools),
    tableauStart: min(tableau),
    finalAt: tableau.find(b => b.index === 2)?.start ?? null,
    end: max(own),
  };
}
