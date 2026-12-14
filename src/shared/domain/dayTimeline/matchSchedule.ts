/**
 * BPM - Escrime - Heure prévue de chaque match (#2473, docs/adr/0070 §1)
 * Déduite des blocs du plan de la journée (même appel du planificateur que la fin estimée et la
 * vue Plan) : poule, rang du match parmi ses matchs non réglés de sa série (une par piste,
 * poule dédoublée, docs/adr/0074) × durée unitaire ; tour de
 * tableau, vagues sur les pistes du bloc. Règle pure : heure injectée par `day.now`.
 * Licensed under GPL-3.0
 */
import { MatchStatus } from '../../types';
import { isPoolMatchSettled } from '../pools/poolCompletion';
import { firstTableauRound, isTableauBout } from '../tableau/tableauBouts';
import { occupiedBy, unitMs, type PlannedBlock } from '../planning/dayPlanner';
import { dayPlanOf, plannerEventOf, type DayFacts, type DayPlanView } from './dayTimeline';

export interface ScheduledPoolMatch {
  id: string;
  status?: string | null;
  fencerA?: { status?: string | null } | null;
  fencerB?: { status?: string | null } | null;
  /** Poule dédoublée : piste du match, donc sa série (docs/adr/0074 §2) */
  strip?: number;
}

export interface ScheduledPool {
  number?: number;
  matches?: ReadonlyArray<ScheduledPoolMatch>;
  /** Poule dédoublée : ses pistes (docs/adr/0074) */
  strips?: ReadonlyArray<number>;
}

export interface ScheduledTableauMatch {
  id: string;
  round?: number;
  position?: number;
  fencerA: unknown;
  fencerB: unknown;
  winner: unknown;
  isBye?: boolean;
  scoreA?: number | null;
  scoreB?: number | null;
}

/** Matchs de l'épreuve demandée, tels que l'état projeté les donne */
export interface ScheduleMatches {
  pools: ReadonlyArray<ScheduledPool>;
  tableau: ReadonlyArray<ScheduledTableauMatch>;
}

const tableauStarted = (m: ScheduledTableauMatch) =>
  (m.scoreA !== null && m.scoreA !== undefined) || (m.scoreB !== null && m.scoreB !== undefined);

/**
 * Heure prévue (ms) des matchs d'une épreuve, d'après les blocs du plan. Un match réglé ou en
 * cours n'en a pas ; un match en cours garde son rang (il occupe la piste). Un match sans bloc
 * (épreuve terminée, sans piste, tableau des places) n'en a pas.
 */
export function matchTimesOf(
  blocks: ReadonlyArray<PlannedBlock>,
  units: { pool: number; tableau: number },
  competitionId: string,
  matches: ScheduleMatches
): Map<string, number> {
  const out = new Map<string, number>();
  const byId = new Map(blocks.map(b => [b.id, b]));

  // Poules : n-ième poule par numéro → bloc `<épreuve>:pool:<n>`, ordre des matchs de la poule
  const pools = [...matches.pools].sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  pools.forEach((pool, i) => {
    const block = byId.get(`${competitionId}:pool:${i + 1}`);
    if (!block) return;
    // Une série par piste (poule dédoublée, docs/adr/0074 §6) : le k-ième de sa série
    const all = pool.matches ?? [];
    const width = pool.strips && pool.strips.length > 1 ? pool.strips.length : 1;
    const seriesOf = (m: ScheduledPoolMatch, index: number) =>
      width > 1 ? (m.strip ?? pool.strips![index % width]) : 0;
    const rank = new Map<number, number>();
    all.forEach((m, index) => {
      if (isPoolMatchSettled(m)) return;
      const series = seriesOf(m, index);
      const k = rank.get(series) ?? 0;
      rank.set(series, k + 1);
      if (m.status !== MatchStatus.IN_PROGRESS) out.set(m.id, block.start + k * units.pool);
    });
  });

  // Tableau principal : tour N (petite finale avec la finale), ordre du tableau, vagues
  const list = [...matches.tableau];
  const first = firstTableauRound(list);
  const rounds = new Map<number, ScheduledTableauMatch[]>();
  for (const m of list) {
    if (m.round == null || m.isBye || m.winner || !isTableauBout(m, first)) continue;
    const size = m.round === 3 ? 2 : m.round;
    rounds.set(size, [...(rounds.get(size) ?? []), m]);
  }
  for (const [size, round] of rounds) {
    const block = byId.get(`${competitionId}:T${size}`);
    if (!block) continue;
    const width = Math.max(1, occupiedBy(block));
    round
      .sort((a, b) => (a.round ?? 0) - (b.round ?? 0) || (a.position ?? 0) - (b.position ?? 0))
      .forEach((m, k) => {
        if (!tableauStarted(m)) out.set(m.id, block.start + Math.floor(k / width) * units.tableau);
      });
  }
  return out;
}

/**
 * Matchs de chaque bloc d'une épreuve, mêmes identifiants que le planificateur : n-ième poule par
 * numéro → `<épreuve>:pool:<n>` ; tour N du tableau principal (petite finale avec la finale) →
 * `<épreuve>:T<N>`, exempts exclus. Sert le début réel d'un bloc commencé (ADR-0077 §5).
 */
export function blockMatchIdsOf(
  competitionId: string,
  matches: ScheduleMatches
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const pools = [...matches.pools].sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  pools.forEach((pool, i) =>
    out.set(
      `${competitionId}:pool:${i + 1}`,
      (pool.matches ?? []).map(m => m.id)
    )
  );
  const list = [...matches.tableau];
  const first = firstTableauRound(list);
  for (const m of list) {
    if (m.round == null || m.isBye || !isTableauBout(m, first)) continue;
    const id = `${competitionId}:T${m.round === 3 ? 2 : m.round}`;
    out.set(id, [...(out.get(id) ?? []), m.id]);
  }
  return out;
}

/**
 * Plan de la journée et heure prévue des matchs d'une de ses épreuves, par un seul appel du
 * planificateur (ADR-0070 §1-2). Épreuve absente des faits : aucune heure.
 */
export function matchScheduleOf(
  day: DayFacts,
  competitionId: string,
  matches: ScheduleMatches
): { plan: DayPlanView; times: Map<string, number> } {
  const { plan } = dayPlanOf(day);
  const c = day.competitions.find(f => f.id === competitionId);
  if (!c) return { plan, times: new Map() };
  const event = plannerEventOf(c, day.now);
  const units = {
    pool: unitMs(event, 'pool', day.durations),
    tableau: unitMs(event, 'tableau', day.durations),
  };
  return { plan, times: matchTimesOf(plan.blocks, units, competitionId, matches) };
}
