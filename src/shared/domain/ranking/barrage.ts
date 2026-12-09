/**
 * BPM - Escrime - Barrage des ex aequo à une barre (docs/adr/0049)
 * Poule de barrage en 5 touches : deux ex aequo, un match ; trois ou plus, tous contre tous,
 * dans l'ordre FIE des matchs de poule. Classement V/M, TD-TR, TD (calculatePoolRanking) sans
 * départage par le classement initial ; une égalité absolue est tirée au sort (par analogie avec FIE o.73.2.f),
 * hasard injecté (ADR-0002). Le barrage ne décide que de l'ordre des ex aequo entre eux.
 * Domaine pur : identifiants et hasard injectés.
 * Licensed under GPL-3.0
 */
import { MatchStatus, type Fencer, type Match, type Pool } from '../../types';
import { generatePoolMatchOrder } from '../pools/poolMatchOrder';
import { calculatePoolRanking } from '../pools/poolRanking';

/** Score maximum d'un match de barrage (FIE o.86.2) */
export const BARRAGE_MAX_SCORE = 5;

/** Coupe en attente : phase dont le classement est coupé, rang de la barre */
export interface BarrageAt {
  phase: string;
  bar: number;
}

/** Barrage en cours ou clos (état de session `barrage`, cache du journal) */
export interface BarrageState extends BarrageAt {
  barrageId: string;
  /** Places à attribuer parmi les ex aequo */
  places: number;
  fencerIds: string[];
  /** Poule de barrage : grille, matchs et classement, comme une poule */
  pool: Pool;
  maxScore: number;
  /** Durée d'un match (s) : celle du tour de poules d'où vient le classement */
  timerSeconds?: number;
  /** Clos : identifiants dans l'ordre du barrage */
  order?: string[];
  /** Clos : un tirage au sort a départagé une égalité absolue */
  drawn?: boolean;
  /**
   * Barrage d'une borne d'entrée directe (ADR-0048) : gardé tant que l'épreuve lit la plage ;
   * coupe de qualification : effacé par la coupe qui l'applique
   */
  entry?: boolean;
  /**
   * Barrage d'une borne d'entrée dont la coupe est appliquée (une phase a été tirée avec son
   * ordre) : il ne se rouvre plus par clearScore
   */
  applied?: boolean;
}

/** Ex aequo à départager par un barrage, rendus par la simulation de la coupe */
export interface PendingBarrage extends BarrageAt {
  places: number;
  fencerIds: string[];
  entry?: boolean;
}

/** Matchs du barrage, dans l'ordre FIE de la poule (deux ex aequo : un match) */
export function barrageBouts(fencerIds: readonly string[]): Array<[string, string]> {
  if (fencerIds.length < 2) return [];
  return generatePoolMatchOrder(fencerIds.length).map(([a, b]) => [
    fencerIds[a - 1],
    fencerIds[b - 1],
  ]);
}

/** Poule de barrage : tireurs (rang d'entrée retiré : pas de départage par lui) et matchs */
export function barragePool(input: {
  barrageId: string;
  fencers: readonly Fencer[];
  matches: ReadonlyArray<{ matchId: string; fencerAId: string; fencerBId: string }>;
  now: Date;
}): Pool {
  const byId = new Map(input.fencers.map(f => [f.id, { ...f, ranking: undefined }]));
  const matches: Match[] = input.matches.map((m, i) => ({
    id: m.matchId,
    number: i + 1,
    fencerA: byId.get(m.fencerAId) ?? null,
    fencerB: byId.get(m.fencerBId) ?? null,
    scoreA: null,
    scoreB: null,
    maxScore: BARRAGE_MAX_SCORE,
    status: MatchStatus.NOT_STARTED,
    poolId: input.barrageId,
    createdAt: input.now,
    updatedAt: input.now,
  }));
  return {
    id: input.barrageId,
    number: 1,
    phaseId: 'barrage',
    fencers: [...byId.values()],
    matches,
    referees: [],
    isComplete: false,
    hasError: false,
    ranking: [],
    createdAt: input.now,
    updatedAt: input.now,
  };
}

/** Tous les matchs du barrage sont joués */
export const barrageComplete = (pool: Pool): boolean =>
  pool.matches.length > 0 && pool.matches.every(m => m.status === MatchStatus.FINISHED);

/**
 * Ordre du barrage clos : classement de la poule (V/M, TD-TR, TD), égalité absolue tirée au
 * sort (mélange de Fisher-Yates, hasard injecté)
 */
export function rankBarrage(pool: Pool, random: () => number): { order: string[]; drawn: boolean } {
  const ranking = calculatePoolRanking(pool);
  const key = (r: (typeof ranking)[number]) => `${r.ratio}|${r.index}|${r.touchesScored}`;
  const order: string[] = [];
  let drawn = false;
  for (let i = 0; i < ranking.length;) {
    let j = i + 1;
    while (j < ranking.length && key(ranking[j]) === key(ranking[i])) j++;
    const group = ranking.slice(i, j).map(r => r.fencer.id);
    if (group.length > 1) {
      drawn = true;
      for (let k = group.length - 1; k > 0; k--) {
        const x = Math.floor(random() * (k + 1));
        [group[k], group[x]] = [group[x], group[k]];
      }
    }
    order.push(...group);
    i = j;
  }
  return { order, drawn };
}

/** Lecture tolérante d'un barrage de l'état de session */
export function barrageStateOf(value: unknown): BarrageState | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<BarrageState>;
  if (typeof v.barrageId !== 'string' || typeof v.phase !== 'string' || !v.pool) return null;
  return v as BarrageState;
}

/**
 * Barrages de l'état de session (docs/adr/0049, amendée le 2026-11-29) : un par coupe (phase et
 * barre), liste `barrages` ; un état écrit avant la liste (objet unique `barrage`) est relu
 */
export function barragesStateOf(session: {
  barrages?: unknown;
  barrage?: unknown;
}): BarrageState[] {
  if (Array.isArray(session.barrages)) {
    return session.barrages.map(barrageStateOf).filter((b): b is BarrageState => !!b);
  }
  const legacy = barrageStateOf(session.barrage);
  return legacy ? [legacy] : [];
}

/** Barrage en cours (pas encore clos) ; un seul à la fois */
export const openBarrage = (list: readonly BarrageState[]): BarrageState | null =>
  list.find(b => !b.order) ?? null;

/**
 * Barrage ouvert devenu inutile (docs/adr/0049, amendée le 2026-11-30) : après un retrait, les
 * ex aequo restants tiennent dans les places. Seul ce barrage-là est effacé par la coupe ou le
 * tirage écrit ensuite (moteur et projection, même règle) ; un barrage encore exigé reste.
 */
export const isObsoleteOpenBarrage = (
  b: { order?: readonly string[] | null; fencerIds: readonly string[]; places: number },
  isWithdrawnFencer: (fencerId: string) => boolean
): boolean => !b.order && b.fencerIds.filter(id => !isWithdrawnFencer(id)).length <= b.places;

/** Barrage dont la poule contient le match ; null : aucun */
export const barrageOfMatch = (
  list: readonly BarrageState[],
  matchId: string
): BarrageState | null => list.find(b => b.pool.matches.some(m => m.id === matchId)) ?? null;

/**
 * Ordre des barrages clos d'une phase, mis bout à bout (les ex aequo de deux barres sont
 * disjoints : l'ordre relatif de chaque bloc est gardé) ; undefined : aucun
 */
export function closedBarrageOrder(
  list: readonly BarrageState[],
  phase: string
): string[] | undefined {
  const order = list.filter(b => b.order && b.phase === phase).flatMap(b => b.order!);
  return order.length > 0 ? order : undefined;
}

/** Un barrage clos de la phase et de la barre départage-t-il tous ces ex aequo ? */
export const barrageResolves = (
  list: readonly BarrageState[],
  phase: string,
  tied: { rank: number; fencerIds: readonly string[] }
): boolean =>
  list.some(
    b =>
      !!b.order &&
      b.phase === phase &&
      b.bar === tied.rank &&
      tied.fencerIds.every(id => b.order!.includes(id))
  );

/** Liste avec ce barrage remplacé (même identifiant) ou ajouté ; null : retiré */
export function withBarrage(
  list: readonly BarrageState[],
  barrageId: string,
  next: BarrageState | null
): BarrageState[] {
  const others = list.filter(b => b.barrageId !== barrageId);
  return next ? [...others, next] : others;
}
