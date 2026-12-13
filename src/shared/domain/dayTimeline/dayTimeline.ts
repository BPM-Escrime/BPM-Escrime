/**
 * BPM - Escrime - État temporel des épreuves d'une journée : onglet Salle (#2706, docs/adr/0067)
 * Règles pures : entrée du planificateur recalée sur l'état des épreuves (fin estimée), signaux
 * de blocage (pastille rouge), statut de la pastille. Heure fournie par l'appelant ; le moteur lit
 * les faits, le domaine décide.
 * Licensed under GPL-3.0
 */
import { FencerStatus } from '../../types';
import type { DayLiveArena, DayUnavailability, StripRule } from '../../types/eventDay';
import { intervalsOf, type Interval } from '../availability/availability';
import { weaponCode, type DurationSources } from '../durations/matchDurations';
import { isPoolMatchSettled } from '../pools/poolCompletion';
import { countRoundProgress, type TableauBoutLike } from '../tableau/tableauBouts';
import {
  DEFAULT_POOL_SIZE,
  DEFAULT_REST_MS,
  occupiedBy,
  planDay,
  tableauRounds,
  unitMs,
  type DayPlan,
  type FixedBlock,
  type PlannedBlock,
  type PlannedEvent,
  type PlannerAlert,
  type PlannerEvent,
  type PlannerInput,
  type RefereeAbsence,
} from '../planning/dayPlanner';
import type { ProgressPhase } from '../progress/competitionProgress';
import {
  fencerOverlaps,
  poolFencing,
  refereeFencing,
  type DayEntry,
  type DayRefereePerson,
  type RefereeFencing,
} from './dayPeople';

const MIN = 60_000;

/** Seuil de la pastille rouge par défaut (minutes, réglage du poste `dayBlockedMinutes`) */
export const DEFAULT_BLOCKED_MINUTES = 10;
export const MIN_BLOCKED_MINUTES = 1;
export const MAX_BLOCKED_MINUTES = 120;

/** Repos entre deux tours d'une épreuve (minutes, réglage du poste `dayRestMinutes`, ADR-0069 §4) */
export const DEFAULT_REST_MINUTES = DEFAULT_REST_MS / 60_000;
export const MAX_REST_MINUTES = 60;

// ── Faits lus par le moteur ──────────────────────────────────────────────────

/** Poule du tour courant : taille, matchs réglés, piste */
export interface PoolFact {
  number: number;
  size: number;
  entered: number;
  total: number;
  strip: number | null;
  /** Poule dédoublée (docs/adr/0074) : ses pistes, 2 au moins */
  strips?: number[];
}

/** Tour du tableau principal (taille 64, 32… 2 = finale, petite finale comprise) */
export interface TableauRoundFact {
  size: number;
  entered: number;
  total: number;
}

/** Une épreuve de la journée vue par le planificateur */
export interface CompetitionFacts {
  id: string;
  weapon: string;
  gender?: string;
  category?: string;
  /** Effectif : pointés s'il y en a, sinon inscrits */
  fencers: number;
  /** Épreuve par équipes : non modélisée par le planificateur */
  team: boolean;
  /** Horaire de début (ms) ; null : dès maintenant */
  scratchAt: number | null;
  order: number;
  /** La formule a un tour de poules */
  pools: boolean;
  /** Taille de poule de la formule (`poolSizeMax`) ; défaut 7 */
  poolSize?: number;
  /** Pistes par poule de la formule (`stripsPerPool`, docs/adr/0074) ; défaut 1 */
  stripsPerPool?: number;
  poolMaxScore: number;
  /** La formule a un tableau */
  tableau: boolean;
  tableauMaxScore: number;
  /** Poules tirées du tour courant ; vide : pas encore tirées */
  poolFacts: PoolFact[];
  /** Tours du tableau construit ; vide : pas encore construit */
  tableauFacts: TableauRoundFact[];
  /** Dernière activité (journal ou état de session), ms ; null : aucune */
  lastActivityAt: number | null;
  /** Épreuve terminée (aucun bloc à placer) */
  finished: boolean;
  /** Pistes hors service pour l'épreuve (setStripAvailability, ADR-0015) */
  closedStrips?: number[];
}

export interface DayFacts {
  competitions: CompetitionFacts[];
  /** Pistes de la journée (1…N) et leurs réservations (#1878) */
  stripCount: number;
  stripRules?: Record<number, StripRule>;
  /** Arbitres de la journée par code arme */
  referees?: Record<string, number>;
  /** Fenêtres d'indisponibilité des pistes, par numéro (docs/adr/0068) */
  stripWindows?: Record<number, Interval[]>;
  /** Absences datées des arbitres, par arme (docs/adr/0068) */
  refereeAbsences?: RefereeAbsence[];
  durations?: DurationSources;
  /** Repos entre deux tours d'une épreuve (ms) ; défaut du planificateur */
  restMs?: number;
  /** Tireurs non retirés des épreuves individuelles (docs/adr/0071) */
  entries?: DayEntry[];
  /** Arbitres de la journée vus comme personnes (docs/adr/0071 §4) */
  refereePeople?: DayRefereePerson[];
  now: number;
}

const doneAt = (c: CompetitionFacts, now: number): number => Math.min(c.lastActivityAt ?? now, now);

/** Qualifiés du tableau construit : moitié de la taille du premier tour + ses matchs réels */
function qualifiersOf(rounds: TableauRoundFact[]): number | undefined {
  if (rounds.length === 0) return undefined;
  const first = rounds.reduce((a, b) => (b.size > a.size ? b : a));
  return first.size / 2 + first.total;
}

export function plannerEventOf(c: CompetitionFacts, now: number): PlannerEvent {
  const sortedPools = [...c.poolFacts].sort((a, b) => a.number - b.number);
  const poolSizes = sortedPools.map(p => p.size);
  // Pistes de chaque poule tirée (poule dédoublée, docs/adr/0074 §6)
  const poolStrips = sortedPools.map(p => stripsOfPool(p).length || 1);
  return {
    id: c.id,
    weapon: c.weapon,
    gender: c.gender,
    category: c.category,
    fencers: c.fencers,
    scratchAt: c.scratchAt ?? now,
    order: c.order,
    // Tableau construit sans poules connues : le tour de poules est derrière
    pools: c.pools && !(c.tableauFacts.length > 0 && poolSizes.length === 0),
    ...(poolSizes.length > 0 ? { poolSizes } : {}),
    ...(poolStrips.some(n => n > 1) ? { poolStrips } : {}),
    ...(c.stripsPerPool && c.stripsPerPool > 1 ? { stripsPerPool: c.stripsPerPool } : {}),
    poolSize: c.poolSize ?? DEFAULT_POOL_SIZE,
    poolMaxScore: c.poolMaxScore,
    tableau: c.tableau,
    qualifiers: qualifiersOf(c.tableauFacts),
    tableauMaxScore: c.tableauMaxScore,
    ...(c.closedStrips?.length ? { closedStrips: [...c.closedStrips] } : {}),
  };
}

/**
 * Blocs figés d'une épreuve (recalage en direct, ADR-0067 §3) : terminés dans le passé, commencés
 * de maintenant à maintenant + matchs restants × durée unitaire. Les blocs à venir restent libres.
 */
export function fixedBlocksOf(
  c: CompetitionFacts,
  event: PlannerEvent,
  stripCount: number,
  now: number,
  durations?: DurationSources
): FixedBlock[] {
  const fixed: FixedBlock[] = [];
  const past = doneAt(c, now);
  const sorted = [...c.poolFacts].sort((a, b) => a.number - b.number);
  const poolUnit = unitMs(event, 'pool', durations);
  sorted.forEach((p, i) => {
    const id = `${c.id}:pool:${i + 1}`;
    const strips = stripsOfPool(p);
    // Poule dédoublée : ses N pistes à la fois (docs/adr/0074 §6, ADR-0067 §3 amendée)
    const width = Math.max(1, strips.length);
    if (p.total > 0 && p.entered >= p.total) fixed.push({ id, strips, start: past, end: past });
    else if (p.entered > 0)
      fixed.push({
        id,
        strips,
        start: now,
        end: now + Math.ceil((p.total - p.entered) / width) * poolUnit,
        ...(strips.length === 0 ? { referees: 1 } : {}),
      });
  });
  // Tableau construit : tours réglés figés dans le passé, tour commencé figé à partir de maintenant
  if (c.tableauFacts.length > 0) {
    const tableauUnit = unitMs(event, 'tableau', durations);
    const width = Math.max(1, stripCount);
    for (const r of tableauRounds(event.qualifiers ?? c.fencers)) {
      const fact = c.tableauFacts.find(f => f.size === r.size);
      if (!fact || fact.total === 0) continue;
      const id = `${c.id}:T${r.size}`;
      const remaining = fact.total - fact.entered;
      if (remaining <= 0) fixed.push({ id, strips: [], start: past, end: past });
      else if (fact.entered > 0) {
        const occupied = Math.min(remaining, width);
        const waves = Math.ceil(remaining / occupied);
        // Pistes du tour non connues : il en occupe min(restants, pistes), autant d'arbitres
        fixed.push({
          id,
          strips: [],
          start: now,
          end: now + waves * tableauUnit,
          referees: occupied,
        });
      }
    }
  }
  return fixed;
}

/** Pistes d'une poule tirée : les siennes (poule dédoublée), sa piste, ou aucune */
const stripsOfPool = (p: PoolFact): number[] =>
  p.strips && p.strips.length > 1 ? [...p.strips] : p.strip ? [p.strip] : [];

/** Entrée du planificateur pour les épreuves en cours ou à venir (terminées et équipes exclues) */
export function plannerInputOf(day: DayFacts): PlannerInput {
  const planned = day.competitions.filter(c => !c.finished && !c.team && c.fencers >= 2);
  const events = planned.map(c => plannerEventOf(c, day.now));
  const fixed = planned.flatMap((c, i) =>
    fixedBlocksOf(c, events[i], day.stripCount, day.now, day.durations)
  );
  const strips = Array.from({ length: Math.max(0, day.stripCount) }, (_, i) => ({
    number: i + 1,
    ...(day.stripRules?.[i + 1] ? { rule: day.stripRules[i + 1] } : {}),
    ...(day.stripWindows?.[i + 1]?.length ? { closed: day.stripWindows[i + 1] } : {}),
  }));
  return {
    events,
    strips,
    referees: day.referees,
    ...(day.refereeAbsences?.length ? { refereeAbsences: day.refereeAbsences } : {}),
    durations: day.durations,
    ...(day.restMs !== undefined ? { restMs: day.restMs } : {}),
    fixed,
    now: day.now,
  };
}

/** Segment de charge des arbitres d'une arme (docs/adr/0069 §3) */
export interface RefereeLoadSegment {
  weapon: string;
  from: number;
  to: number;
  /** Pistes occupées par l'arme = arbitres nécessaires */
  needed: number;
  /** Arbitres de l'arme moins les absents ; null : arme sans arbitre déclaré (pas de limite) */
  available: number | null;
}

/** Alertes du plan : celles du planificateur, tireurs communs et arbitres qui tirent (ADR-0071) */
export type DayAlert =
  | PlannerAlert
  | {
      type: 'fencer_overlap';
      name: string;
      eventIds: [string, string];
      blockIds: [string, string];
      certain: boolean;
      at: number;
    }
  | {
      type: 'referee_fencing';
      name: string;
      /** Épreuve où il tire */
      eventId: string;
      blockId: string;
      certain: boolean;
      /** Début de son créneau de tireur */
      at: number;
    };

/** Plan de la journée servi à la vue Plan (docs/adr/0069 §2) ; instants en ms */
export interface DayPlanView {
  restMs: number;
  /** Blocs à venir ou commencés ; les blocs réglés (durée nulle) ne sont pas servis */
  blocks: PlannedBlock[];
  events: PlannedEvent[];
  alerts: DayAlert[];
  refereeLoad: RefereeLoadSegment[];
}

/**
 * Charge des arbitres par arme : pour chaque créneau où l'arme occupe des pistes, arbitres
 * nécessaires (une piste, un arbitre ; un tour commencé sans piste connue compte les pistes qu'il
 * occupe, min(matchs restants, pistes), ADR-0067 §3)
 * et disponibles (arbitres de l'arme moins les absences datées, ADR-0068). Segments contigus,
 * fusionnés quand rien ne change.
 */
export function refereeLoadOf(
  blocks: ReadonlyArray<PlannedBlock>,
  weaponOf: ReadonlyMap<string, string>,
  referees: Readonly<Record<string, number>> | undefined,
  absences: ReadonlyArray<RefereeAbsence> = []
): RefereeLoadSegment[] {
  const byWeapon = new Map<string, PlannedBlock[]>();
  for (const b of blocks) {
    const w = weaponOf.get(b.eventId);
    if (w === undefined || !(b.end > b.start)) continue;
    byWeapon.set(w, [...(byWeapon.get(w) ?? []), b]);
  }
  const out: RefereeLoadSegment[] = [];
  for (const [weapon, list] of [...byWeapon].sort((a, b) => a[0].localeCompare(b[0]))) {
    const own = absences.filter(a => weaponCode(a.weapon) === weapon && a.end > a.start);
    const cap = referees?.[weapon];
    const cuts = new Set<number>();
    for (const b of list) cuts.add(b.start).add(b.end);
    const lo = Math.min(...list.map(b => b.start));
    const hi = Math.max(...list.map(b => b.end));
    for (const a of own) {
      if (a.start > lo && a.start < hi) cuts.add(a.start);
      if (a.end > lo && a.end < hi) cuts.add(a.end);
    }
    const times = [...cuts].sort((a, b) => a - b);
    for (let i = 0; i + 1 < times.length; i++) {
      const from = times[i];
      const to = times[i + 1];
      const needed = list
        .filter(b => b.start < to && b.end > from)
        .reduce((n, b) => n + occupiedBy(b), 0);
      if (needed === 0) continue;
      const away = own.filter(a => a.start < to && a.end > from).length;
      const available = cap === undefined ? null : Math.max(0, cap - away);
      const last = out[out.length - 1];
      if (
        last &&
        last.weapon === weapon &&
        last.to === from &&
        last.needed === needed &&
        last.available === available
      )
        last.to = to;
      else out.push({ weapon, from, to, needed, available });
    }
  }
  return out;
}

/** Arbitres qui tirent, sur les blocs placés (docs/adr/0071 §4) */
const fencingOf = (day: DayFacts, blocks: ReadonlyArray<PlannedBlock>): RefereeFencing[] =>
  day.refereePeople?.length && day.entries?.length
    ? refereeFencing(blocks, day.refereePeople, day.entries, day.now)
    : [];

/**
 * Fenêtres d'indisponibilité des arbitres qui tirent, en poule (certain, dur) : une absence par
 * arme de l'arbitre (docs/adr/0071 §4, ADR-0068)
 */
function fencingAbsences(day: DayFacts, fencing: ReadonlyArray<RefereeFencing>): RefereeAbsence[] {
  const dayWeapons = day.competitions.map(c => c.weapon);
  const weaponsOf = new Map((day.refereePeople ?? []).map(r => [r.id, r.weapons]));
  return poolFencing(fencing).flatMap(f =>
    refereeWeapons(weaponsOf.get(f.refereeId) ?? [], dayWeapons).map(weapon => ({
      weapon,
      start: f.start,
      end: f.end,
    }))
  );
}

/**
 * Plan de la journée et fin estimée de chaque épreuve (ADR-0067 §3, ADR-0069 §2). Arbitres qui
 * tirent (docs/adr/0071 §4) : une première passe donne leurs créneaux de poule, retirés de la
 * capacité et servis à tous les lecteurs ; la seconde fait foi pour le plan, seul résultat servi. Fin : null pour une épreuve terminée, par
 * équipes, sans tireur ni piste.
 */
export function dayPlanOf(day: DayFacts): {
  ends: Map<string, number | null>;
  plan: DayPlanView;
  fencing: RefereeFencing[];
} {
  const ends = new Map<string, number | null>(day.competitions.map(c => [c.id, null]));
  const restMs = day.restMs ?? DEFAULT_REST_MS;
  const input = plannerInputOf(day);
  if (input.events.length === 0 || input.strips.length === 0)
    return {
      ends,
      plan: { restMs, blocks: [], events: [], alerts: [], refereeLoad: [] },
      fencing: [],
    };
  let plan: DayPlan = planDay(input);
  // Créneaux des arbitres qui tirent : première passe, servis tels quels aux quatre lecteurs
  // (planificateur, affectation, listRefereeAbsences, alerte), mêmes heures partout
  // (docs/adr/0071 §4)
  const fencing = fencingOf(
    day,
    plan.blocks.filter(b => b.end > b.start)
  );
  const extra = fencingAbsences(day, fencing);
  const absences = [...(day.refereeAbsences ?? []), ...extra];
  if (extra.length > 0) plan = planDay({ ...input, refereeAbsences: absences });
  // Une seule estimation (ADR-0069 §2) : la fin servie au plan est celle de la ligne, pas avant
  // maintenant
  const events = plan.events.map(e =>
    e.end !== null && Number.isFinite(e.end) ? { ...e, end: Math.max(e.end, day.now) } : e
  );
  for (const e of events) {
    if (e.end !== null && Number.isFinite(e.end)) ends.set(e.eventId, e.end);
  }
  const blocks = plan.blocks.filter(b => b.end > b.start);
  const weaponOf = new Map(day.competitions.map(c => [c.id, weaponCode(c.weapon)]));
  const alerts: DayAlert[] = [
    ...plan.alerts,
    ...fencerOverlaps(blocks, day.entries ?? [], restMs, day.now).map(o => ({
      type: 'fencer_overlap' as const,
      ...o,
    })),
    ...fencing.map(f => ({
      type: 'referee_fencing' as const,
      name: f.name,
      eventId: f.eventId,
      blockId: f.blockId,
      certain: f.certain,
      at: f.fencesAt,
    })),
  ];
  return {
    ends,
    plan: {
      restMs,
      blocks,
      events,
      alerts,
      refereeLoad: refereeLoadOf(blocks, weaponOf, day.referees, absences),
    },
    fencing,
  };
}

/** Fin estimée de chaque épreuve (ms) ; null : terminée, par équipes, sans tireur ni piste */
export function estimatedEnds(day: DayFacts): Map<string, number | null> {
  return dayPlanOf(day).ends;
}

/** Repos valide du réglage du poste (minutes), défaut sinon */
export function restMinutesOf(value: unknown): number {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_REST_MINUTES
    ? value
    : DEFAULT_REST_MINUTES;
}

// ── Pastille ─────────────────────────────────────────────────────────────────

export type BlockSignalKind = 'phase_settled' | 'strip_idle' | 'match_waiting';

export interface BlockSignal {
  kind: BlockSignalKind;
  /** Début de l'attente (ms) */
  since: number;
  strip?: number;
}

export type TimelineStatus = 'finished' | 'blocked' | 'unscheduled';

/** Phase dont tous les matchs sont réglés sans que la suivante soit lancée */
export function isPhaseSettled(
  phase: ProgressPhase,
  entered: number | null,
  total: number | null
): boolean {
  if (phase.kind !== 'pools' && phase.kind !== 'placement') return false;
  return total !== null && total > 0 && entered !== null && entered >= total;
}

/** Tableau entièrement réglé : l'épreuve est terminée pour la salle (plus rien à jouer) */
export function isTableauDone(
  phase: ProgressPhase,
  entered: number | null,
  total: number | null
): boolean {
  return phase.kind === 'tableau' && total !== null && total > 0 && (entered ?? 0) >= total;
}

/** Fin de la formule vue par la salle : tours de poules prévus, et une suite après eux ou non */
export interface FormulaEnd {
  poolRounds: number;
  /** Tableau, quête ou scission après les poules */
  afterPools: boolean;
}

/** Réglages lus pour la fin de la formule : formule v2 si elle est enregistrée, sinon réglages plats */
export interface FormulaEndSettings {
  poolRounds?: number;
  hasDirectElimination?: boolean;
  questEnabled?: boolean;
  formula?: { version?: number; phases?: ReadonlyArray<{ kind: string }> } | null;
}

/** Fin de la formule ; sans réglage : un tour de poules puis un tableau */
export function formulaEndOf(settings: FormulaEndSettings | undefined): FormulaEnd {
  const phases = settings?.formula?.version === 2 ? settings.formula.phases : undefined;
  if (phases && phases.length > 0) {
    return {
      poolRounds: Math.max(1, phases.filter(p => p.kind === 'pool').length),
      afterPools: phases.some(p => p.kind !== 'pool'),
    };
  }
  return {
    poolRounds: Math.max(1, settings?.poolRounds ?? 1),
    afterPools: settings?.hasDirectElimination !== false || settings?.questEnabled === true,
  };
}

type ProgressLike = {
  phase: ProgressPhase;
  matchesEntered: number | null;
  matchesTotal: number | null;
};

/**
 * Dernier tour de poules d'une formule sans suite, entièrement réglé : plus rien à lancer
 * (ADR-0067 §4, amendement du 2026-12-13)
 */
export function isLastPhaseSettled(progress: ProgressLike, end: FormulaEnd | undefined): boolean {
  const { phase } = progress;
  return (
    !!end &&
    !end.afterPools &&
    phase.kind === 'pools' &&
    (phase.round ?? 1) >= end.poolRounds &&
    isPhaseSettled(phase, progress.matchesEntered, progress.matchesTotal)
  );
}

/**
 * Épreuve terminée pour la salle : phase finie, tableau entièrement réglé, ou dernier tour de
 * poules réglé d'une formule sans tableau (ADR-0067 §4, amendement du 2026-12-13)
 */
export function isCompetitionDone(progress: ProgressLike, end?: FormulaEnd): boolean {
  return (
    progress.phase.kind === 'finished' ||
    isTableauDone(progress.phase, progress.matchesEntered, progress.matchesTotal) ||
    isLastPhaseSettled(progress, end)
  );
}

/** Réglages de formule lus par le planificateur (forme des réglages d'épreuve) */
export interface FormulaSettingsLike {
  /** Formule v2 : pistes par poule du 1er tour (docs/adr/0074) */
  formula?: { phases: ReadonlyArray<{ kind: string; stripsPerPool?: number }> };
  poolRounds?: number;
  poolSizeMax?: number;
  defaultPoolMaxScore?: number;
  hasDirectElimination?: boolean;
  defaultTableMaxScore?: number;
}

/** Formule de l'épreuve pour le planificateur : un tour de poules et un tableau sauf mention
 * contraire, poules à 5 touches, tableau à 15, taille de poule par défaut (7) */
export function formulaFactsOf(
  settings: FormulaSettingsLike | undefined
): Pick<
  CompetitionFacts,
  'pools' | 'poolSize' | 'poolMaxScore' | 'tableau' | 'tableauMaxScore' | 'stripsPerPool'
> {
  const firstPool = settings?.formula?.phases.find(p => p.kind === 'pool');
  const stripsPerPool = firstPool?.stripsPerPool;
  return {
    ...(stripsPerPool && stripsPerPool > 1 ? { stripsPerPool } : {}),
    pools: (settings?.poolRounds ?? 1) > 0,
    poolSize: settings?.poolSizeMax ?? DEFAULT_POOL_SIZE,
    poolMaxScore: settings?.defaultPoolMaxScore ?? 5,
    tableau: settings?.hasDirectElimination !== false,
    tableauMaxScore: settings?.defaultTableMaxScore ?? 15,
  };
}

export interface SignalInput {
  phase: ProgressPhase;
  matchesEntered: number | null;
  matchesTotal: number | null;
  lastActivityAt: number | null;
  /** Pistes libres portant du travail en attente de l'épreuve, depuis leur première observation */
  idleStrips: Array<{ strip: number; since: number }>;
  /** Matchs chargés sans touche, depuis leur première observation */
  waitingMatches: Array<{ strip: number; since: number }>;
  /** Fin de la formule : pas de « suite non lancée » quand rien ne suit */
  formulaEnd?: FormulaEnd;
}

/** Signaux de blocage qui durent depuis le seuil (ADR-0067 §4) ; pas de suite à lancer : pas de
 * `phase_settled` (amendement du 2026-12-13) */
export function blockSignals(input: SignalInput, now: number, thresholdMs: number): BlockSignal[] {
  const out: BlockSignal[] = [];
  const old = (since: number) => now - since >= thresholdMs;
  if (
    input.lastActivityAt !== null &&
    isPhaseSettled(input.phase, input.matchesEntered, input.matchesTotal) &&
    !isLastPhaseSettled(input, input.formulaEnd) &&
    old(input.lastActivityAt)
  ) {
    out.push({ kind: 'phase_settled', since: input.lastActivityAt });
  }
  for (const s of input.idleStrips)
    if (old(s.since)) out.push({ kind: 'strip_idle', since: s.since, strip: s.strip });
  for (const m of input.waitingMatches)
    if (old(m.since)) out.push({ kind: 'match_waiting', since: m.since, strip: m.strip });
  return out.sort((a, b) => a.since - b.since);
}

/** Statut de la pastille : jamais de vert par défaut, l'orange attend le plan publié (#2702) */
export function timelineStatus(finished: boolean, blocks: BlockSignal[]): TimelineStatus {
  if (finished) return 'finished';
  return blocks.length > 0 ? 'blocked' : 'unscheduled';
}

/** Seuil valide du réglage du poste (minutes), défaut sinon */
export function blockedThresholdMinutes(value: unknown): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= MIN_BLOCKED_MINUTES && n <= MAX_BLOCKED_MINUTES
    ? n
    : DEFAULT_BLOCKED_MINUTES;
}

export const minutesToMs = (minutes: number): number => minutes * MIN;

/**
 * Première observation de chaque attente (ADR-0067 §4) : une clé déjà vue garde son heure, une
 * nouvelle prend `now`, une clé disparue est oubliée.
 */
export function trackFirstSeen(
  previous: ReadonlyMap<string, number>,
  present: Iterable<string>,
  now: number
): Map<string, number> {
  const next = new Map<string, number>();
  for (const key of present) next.set(key, previous.get(key) ?? now);
  return next;
}

/** Poule de l'état projeté (forme lue par le moteur) */
export interface PoolLike {
  number?: number;
  fencers?: unknown[];
  matches?: Array<Parameters<typeof isPoolMatchSettled>[0]>;
  strip?: number;
  strips?: number[];
}

/** Faits des poules : taille, matchs réglés sur matchs, piste (0 ou absente : aucune) */
export function poolFactsOf(pools: ReadonlyArray<PoolLike>): PoolFact[] {
  return pools.map((p, i) => {
    const matches = p.matches ?? [];
    return {
      number: p.number ?? i + 1,
      size: p.fencers?.length ?? 0,
      entered: matches.filter(isPoolMatchSettled).length,
      total: matches.length,
      strip: typeof p.strip === 'number' && p.strip > 0 ? p.strip : null,
      ...(Array.isArray(p.strips) && p.strips.length > 1 ? { strips: [...p.strips] } : {}),
    };
  });
}

/** Tours du tableau principal ; la petite finale (3) compte avec la finale (2) */
export function tableauFactsOf(matches: ReadonlyArray<TableauBoutLike>): TableauRoundFact[] {
  const list = [...matches];
  const sizes = new Set<number>();
  for (const m of list) if (m.round != null) sizes.add(m.round === 3 ? 2 : m.round);
  return [...sizes].map(size => {
    const c = countRoundProgress(list, size);
    const third = size === 2 ? countRoundProgress(list, 3) : { done: 0, total: 0 };
    return { size, entered: c.done + third.done, total: c.total + third.total };
  });
}

/** Armes d'un arbitre : les siennes, ou toutes celles de la journée s'il n'en a aucune */
const refereeWeapons = (
  weapons: ReadonlyArray<unknown>,
  dayWeapons: ReadonlyArray<string>
): string[] => [
  ...new Set((weapons.length ? weapons.map(String) : dayWeapons).map(w => weaponCode(w))),
];

/** Arbitres de la journée par code arme, un arbitre compté une fois par arme ; « toutes armes »
 * (armes vides) compte pour chaque arme des épreuves du jour (armes sans arbitre : pas de limite) */
export function refereesByWeapon(
  weaponsPerReferee: ReadonlyArray<ReadonlyArray<unknown>>,
  dayWeapons: ReadonlyArray<string> = []
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const weapons of weaponsPerReferee)
    for (const w of refereeWeapons(weapons, dayWeapons)) out[w] = (out[w] ?? 0) + 1;
  return out;
}

/**
 * Indisponibilités datées pour le planificateur (docs/adr/0068) : fenêtres des pistes par numéro,
 * absences des arbitres par arme (un arbitre « toutes armes » pour chaque arme du jour).
 */
export function availabilityFactsOf(
  windows: ReadonlyArray<DayUnavailability>,
  referees: ReadonlyArray<{ id: string; weapons: ReadonlyArray<unknown> }>,
  dayWeapons: ReadonlyArray<string>
): { stripWindows: Record<number, Interval[]>; refereeAbsences: RefereeAbsence[] } {
  const stripWindows: Record<number, Interval[]> = {};
  const byStrip = new Map<number, DayUnavailability[]>();
  const byReferee = new Map<string, DayUnavailability[]>();
  for (const w of windows) {
    if (w.resource === 'strip' && w.strip !== null)
      byStrip.set(w.strip, [...(byStrip.get(w.strip) ?? []), w]);
    if (w.resource === 'referee' && w.dayRefereeId !== null)
      byReferee.set(w.dayRefereeId, [...(byReferee.get(w.dayRefereeId) ?? []), w]);
  }
  for (const [strip, ws] of byStrip) stripWindows[strip] = intervalsOf(ws);
  const refereeAbsences: RefereeAbsence[] = [];
  for (const r of referees) {
    const intervals = intervalsOf(byReferee.get(r.id) ?? []);
    for (const weapon of refereeWeapons(r.weapons, dayWeapons))
      for (const i of intervals) refereeAbsences.push({ weapon, start: i.start, end: i.end });
  }
  return { stripWindows, refereeAbsences };
}

/** Effectif de l'épreuve : pointés s'il y en a au moins deux, sinon inscrits actifs (hors forfaits,
 * exclus, abandons) */
export function timelineFencerCount(statuses: ReadonlyArray<FencerStatus | string>): number {
  const out = new Set<string>([
    FencerStatus.FORFAIT,
    FencerStatus.EXCLUDED,
    FencerStatus.ABANDONED,
  ]);
  const active = statuses.filter(s => !out.has(s));
  const checked = active.filter(s => s !== FencerStatus.NOT_CHECKED_IN);
  return checked.length >= 2 ? checked.length : active.length;
}

/** Dernière activité d'une épreuve : la plus récente des heures connues (journal, session) */
export function latestActivity(times: ReadonlyArray<number | null>): number | null {
  const known = times.filter((t): t is number => t !== null && Number.isFinite(t));
  return known.length > 0 ? Math.max(...known) : null;
}

/** Match chargé touché : au moins une touche saisie */
export const isMatchTouched = (
  scoreA: number | null | undefined,
  scoreB: number | null | undefined
) => (scoreA ?? 0) + (scoreB ?? 0) > 0;

/** Piste du tableau de la journée : épreuve en cours (null : libre) et travail en attente */
export interface LiveStripFact {
  strip: number;
  competitionId: string | null;
  candidates: ReadonlyArray<{ competitionId: string }>;
}

/** Attentes observées (ADR-0067 §4) : piste libre avec travail en attente d'une épreuve, match
 * appelé (arène prête, match chargé) sans touche */
export function waitingKeys(
  strips: ReadonlyArray<LiveStripFact>,
  arenas: ReadonlyArray<DayLiveArena>
): string[] {
  const keys: string[] = [];
  for (const s of strips) {
    if (s.competitionId !== null) continue;
    for (const c of new Set(s.candidates.map(x => x.competitionId)))
      keys.push(`idle|${c}|${s.strip}`);
  }
  for (const a of arenas)
    if (a.status === 'ready' && a.matchId && !a.touched)
      keys.push(`wait|${a.competitionId}|${a.strip}|${a.matchId}`);
  return keys;
}

/** Attentes d'une épreuve, d'un genre, avec leur première observation */
export function observedFor(
  seen: ReadonlyMap<string, number>,
  kind: 'idle' | 'wait',
  competitionId: string
): Array<{ strip: number; since: number }> {
  const out: Array<{ strip: number; since: number }> = [];
  for (const [key, since] of seen) {
    const parts = key.split('|');
    if (parts[0] === kind && parts[1] === competitionId)
      out.push({ strip: Number(parts[2]), since });
  }
  return out;
}

// ── Horaires ─────────────────────────────────────────────────────────────────

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Horaire annoncé : début, sinon scratch, sinon appel ("HH:MM") ; null si aucun valide */
export function announcedStart(
  schedule: { checkIn?: string; scratch?: string; start?: string } | undefined
): string | null {
  for (const v of [schedule?.start, schedule?.scratch, schedule?.checkIn]) {
    if (typeof v === 'string' && HHMM.test(v)) return v;
  }
  return null;
}

/** Horodatage local (ms) d'un "HH:MM" à une date ISO AAAA-MM-JJ ; null si invalide */
export function localTimeAt(dateIso: string | undefined, hhmm: string | null): number | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateIso ?? '');
  const t = hhmm ? HHMM.exec(hhmm) : null;
  if (!d || !t) return null;
  return new Date(
    Number(d[1]),
    Number(d[2]) - 1,
    Number(d[3]),
    Number(t[1]),
    Number(t[2])
  ).getTime();
}
