/**
 * BPM - Escrime - Entrées directes à une phase et effectif cible (docs/adr/0048)
 * Une phase (tour de poules, tableau) reçoit des entrées directes (`entries`) : plage du rang
 * d'entrée de l'épreuve ou du classement d'une phase antérieure. Ces tireurs sautent les phases
 * d'avant : une phase intermédiaire ne les compte ni dans sa répartition, ni dans sa
 * qualification. Ordre d'entrée de la phase en blocs : entrées directes dans l'ordre de la liste,
 * puis qualifiés de la phase précédente, chaque bloc à son classement. Effectif cible (`target`) :
 * qualifiés pris dans la phase précédente = `target` − entrées directes présentes. Entrée par
 * numéros de série (`serials`, `count`) et entrée qui complète l'effectif (`ranks.fill`) :
 * docs/adr/0082.
 * Même lecture pour l'écran et le moteur. Domaine pur.
 * Licensed under GPL-3.0
 */

import { FencerStatus, type Fencer, type Pool, type PoolRanking } from '../../types';
import {
  ENTRY_FROM_INITIAL,
  type DirectEntry,
  type FormulaPhaseV2,
  type FormulaV2,
} from './formulaV2';
import { isTableauEligible } from '../fencers/fencerStatus';
import { drawByEntryRank, sortByEntryRank } from '../tableau/tableauDraw';
import { roundRanking } from '../pools/roundSeeding';
import { cutAtBar } from '../ranking/advancement';
import {
  barrageResolves,
  closedBarrageOrder,
  type BarrageState,
  type PendingBarrage,
} from '../ranking/barrage';
import { entrySeeds, rankingAfterStage, type TableauStageRecord } from '../tableau/tableauStage';
import type { TableauMatch } from '../tableau/tableauTypes';

/** Entrées directes d'une phase (aucune pour un Tour Quest ou une scission) */
export const entriesOf = (p: FormulaPhaseV2 | undefined): DirectEntry[] =>
  p && (p.kind === 'pool' || p.kind === 'tableau') && Array.isArray(p.entries) ? p.entries : [];

/** Effectif cible d'une phase ; undefined : selon la règle de qualification */
export const targetOf = (p: FormulaPhaseV2 | undefined): number | undefined =>
  p && (p.kind === 'pool' || p.kind === 'tableau') ? p.target : undefined;

/** La formule a-t-elle des entrées directes ou un effectif cible ? (sinon : déroulé habituel) */
export const hasDirectEntries = (f: FormulaV2 | undefined): boolean =>
  !!f && f.phases.some(p => entriesOf(p).length > 0 || targetOf(p) !== undefined);

/** Une entrée directe porte-t-elle sur l'ordre d'entrée de l'épreuve ? */
export const usesInitialEntries = (f: FormulaV2 | undefined): boolean =>
  !!f && f.phases.some(p => entriesOf(p).some(e => e.from === ENTRY_FROM_INITIAL));

/**
 * Ordre d'entrée encore provisoire pour le tour `round` (ADR-0048) : premier tour, ordre pas encore
 * figé, et formule à entrée par rang d'entrée (les écartés et le serpentin du tour en dépendent).
 * L'écran n'en tire pas les poules : il les montre comme un aperçu et laisse le moteur figer
 * l'ordre puis tirer
 */
export const isEntryOrderProvisional = (
  f: FormulaV2 | undefined,
  round: number,
  entryOrder: unknown
): boolean => round === 1 && !Array.isArray(entryOrder) && usesInitialEntries(f);

/** Index dans `f.phases` du tour de poules `round` (1 = 1er) ; -1 : absent */
export function poolPhaseIndex(f: FormulaV2, round: number): number {
  let r = 0;
  return f.phases.findIndex(p => p.kind === 'pool' && ++r === round);
}

/**
 * Phase dont le classement est coupé au tour de poules `round` (identifiant de la formule) ;
 * sans formule v2, « pool-<round> » : clé des barrages de la coupe (docs/adr/0049), même pour le
 * moteur et l'écran
 */
export function cutPhaseKey(f: FormulaV2 | undefined, round: number): string {
  const i = f ? poolPhaseIndex(f, round) : -1;
  return i >= 0 ? f!.phases[i].id : `pool-${round}`;
}

/** Index dans `f.phases` du tableau `n` (0 = le premier) ; -1 : absent */
export function tableauPhaseIndex(f: FormulaV2, n: number): number {
  let t = -1;
  return f.phases.findIndex(p => p.kind === 'tableau' && ++t === n);
}

/** Tireur présent à l'épreuve : pointé (ou qualifié), ni retiré, ni éliminé */
export const isPresentFencer = (f: Pick<Fencer, 'status'> | undefined): boolean =>
  !!f && f.status !== FencerStatus.NOT_CHECKED_IN && isTableauEligible(f);

/** Ligne de classement sans résultat (rang d'entrée seul) */
const entryRow = (fencer: Fencer, rank: number): PoolRanking => ({
  fencer,
  rank,
  victories: 0,
  defeats: 0,
  matchesPlayed: 0,
  touchesScored: 0,
  touchesReceived: 0,
  index: 0,
  ratio: 0,
  questPoints: 0,
});

/**
 * Ordre d'entrée de l'épreuve (rang d'entrée 1 = premier) : figé au premier tirage (`entryOrder`
 * de l'état de session) ; sinon tireurs présents par rang d'entrée. Avec `random` (gel au premier
 * tirage, ADR-0048) : ex aequo départagés par tirage, non classés à la suite dans un ordre tiré ;
 * sans `random` (aperçu avant le premier tirage) : ex aequo et non classés par nom, provisoire.
 */
export function initialEntryOrder(
  fencers: readonly Fencer[],
  frozen?: unknown,
  random?: () => number
): string[] {
  if (Array.isArray(frozen) && frozen.every(id => typeof id === 'string')) return frozen;
  const present = fencers.filter(isPresentFencer);
  return (random ? drawByEntryRank(present, random) : sortByEntryRank(present)).map(f => f.id);
}

/** Rang d'entrée d'un tireur ; non classé : Infinity (comme `sortByEntryRank`) */
const entryRankOf = (f: Pick<Fencer, 'ranking'>): number =>
  typeof f.ranking === 'number' && Number.isFinite(f.ranking) && f.ranking > 0
    ? f.ranking
    : Infinity;

/**
 * Tireurs `candidates` rangés dans l'ordre `order` (identifiants) ; absents de l'ordre (pointés
 * après le gel) insérés à leur rang d'entrée, après les tireurs de l'ordre de même rang (non
 * classés à la fin), ex aequo et non classés entre eux tirés avec `random`
 */
function inOrderOf<T extends Fencer>(
  candidates: readonly T[],
  order: readonly string[],
  random?: () => number
): T[] {
  const place = new Map(order.map((id, i) => [id, i]));
  const known = candidates
    .filter(c => place.has(c.id))
    .sort((a, b) => place.get(a.id)! - place.get(b.id)!);
  const rest = candidates.filter(c => !place.has(c.id));
  const late = random ? drawByEntryRank(rest, random) : sortByEntryRank(rest);
  const out: T[] = [];
  let j = 0;
  for (const k of known) {
    while (j < late.length && entryRankOf(late[j]) < entryRankOf(k)) out.push(late[j++]);
    out.push(k);
  }
  return [...out, ...late.slice(j)];
}

/**
 * Ordre d'entrée proposé par l'écran au lancement des poules (`generatePools.entryOrder`, ADR-0048
 * amendée le 2026-12-11) : null s'il est recevable. « fencers » : pas exactement les tireurs
 * présents (oubli, répétition, inconnu) ; « rank » : rang d'entrée pas croissant, non classés pas à
 * la fin (seuls ex aequo et non classés se permutent)
 */
export function entryOrderIssue(
  order: readonly string[],
  fencers: readonly Fencer[]
): 'fencers' | 'rank' | null {
  const present = new Map(fencers.filter(isPresentFencer).map(f => [f.id, f]));
  if (
    order.length !== present.size ||
    new Set(order).size !== order.length ||
    order.some(id => !present.has(id))
  )
    return 'fencers';
  for (let i = 1; i < order.length; i++) {
    if (entryRankOf(present.get(order[i - 1])!) > entryRankOf(present.get(order[i])!))
      return 'rank';
  }
  return null;
}

/**
 * Ordre du serpentin d'un premier tour de poules (ADR-0048 : « Un tour de poules répartit cet
 * ordre d'entrée en serpentin » ; FIE o.68.1) : l'ordre d'entrée de l'épreuve, figé au premier
 * tirage (`entryOrder`), ex aequo et non classés déjà tirés au sort ; pas encore figé : tiré avec
 * `random` comme au gel (`initialEntryOrder`), sans `random` provisoire (par nom). Le serpentin
 * trie ensuite sur le classement, tri stable : l'ordre rendu ici départage ex aequo et non classés.
 * Même fonction pour l'écran et le moteur (generatePools).
 */
export function poolEntryOrder<T extends Fencer>(
  candidates: readonly T[],
  entryOrder: unknown,
  random?: () => number
): T[] {
  return Array.isArray(entryOrder) && entryOrder.every(id => typeof id === 'string')
    ? inOrderOf(candidates, entryOrder as string[], random)
    : random
      ? drawByEntryRank(candidates, random)
      : sortByEntryRank(candidates);
}

/** Lecture des phases jouées : rang d'entrée, classement d'une phase, présence */
export interface EntryContext {
  /** Ordre d'entrée de l'épreuve, rang = place */
  initial: PoolRanking[];
  /** Classement d'une phase jouée (index dans `f.phases`) ; null : pas encore jouée */
  phaseRanking: (index: number) => PoolRanking[] | null;
  present: (id: string) => boolean;
  /** Barrages en cours ou clos (docs/adr/0049) : ordre appliqué à la borne d'une entrée */
  barrages?: readonly BarrageState[];
}

/**
 * Contexte des entrées directes : tours de poules joués ou en cours (`rounds[r - 1]` : tour r),
 * tableaux arrêtés clos (`stages`), tireurs courants, ordre d'entrée figé (`entryOrder`)
 */
export function entryContextOf(input: {
  formula: FormulaV2;
  fencers: readonly Fencer[];
  entryOrder?: unknown;
  rounds: readonly Pool[][];
  stages: readonly TableauStageRecord[];
  isLaserSabre: boolean;
  barrages?: readonly BarrageState[];
}): EntryContext {
  const byId = new Map(input.fencers.map(f => [f.id, f]));
  const initial = initialEntryOrder(input.fencers, input.entryOrder)
    .map(id => byId.get(id))
    .filter((f): f is Fencer => !!f)
    .map((f, i) => entryRow(f, i + 1));
  const cache = new Map<number, PoolRanking[] | null>();
  const phaseRanking = (index: number): PoolRanking[] | null => {
    if (cache.has(index)) return cache.get(index) ?? null;
    const phase = input.formula.phases[index];
    let out: PoolRanking[] | null = null;
    if (phase?.kind === 'pool') {
      const round = input.formula.phases.slice(0, index + 1).filter(p => p.kind === 'pool').length;
      const pools = input.rounds[round - 1];
      if (pools?.length) {
        out = [...roundRanking(pools, input.isLaserSabre)].sort((a, b) => a.rank - b.rank);
      }
    } else if (phase?.kind === 'tableau') {
      const n = input.formula.phases.slice(0, index).filter(p => p.kind === 'tableau').length;
      const stage = input.stages[n];
      if (stage) out = stageRanking(stage, byId);
    }
    cache.set(index, out);
    return out;
  };
  return {
    initial,
    phaseRanking,
    present: id => isPresentFencer(byId.get(id)),
    barrages: input.barrages ?? [],
  };
}

/**
 * Classement d'un tableau arrêté clos : restants par rang d'entrée, puis éliminés dans l'ordre
 * du classement de l'étape (tour atteint, puis rang d'entrée, ADR-0037)
 */
function stageRanking(stage: TableauStageRecord, byId: ReadonlyMap<string, Fencer>): PoolRanking[] {
  const seeds = entrySeeds(stage.matches);
  const out = new Set(stage.eliminated.map(e => e.fencerId));
  const restants = [...seeds.entries()]
    .filter(([id]) => !out.has(id))
    .sort((a, b) => a[1] - b[1])
    .map(([id]) => id);
  return [...restants, ...stage.eliminated.map(e => e.fencerId)]
    .map(id => byId.get(id))
    .filter((f): f is Fencer => !!f)
    .map((f, i) => entryRow(f, i + 1));
}

/** Index de la phase désignée par une entrée ; -1 : rang d'entrée ou phase inconnue */
const sourceIndex = (f: FormulaV2, entry: DirectEntry): number =>
  entry.from === ENTRY_FROM_INITIAL ? -1 : f.phases.findIndex(p => p.id === entry.from);

/** Le numéro de série d'un tireur est-il dans l'intervalle `serials` ? Non classé : jamais */
const inSerials = (f: Pick<Fencer, 'ranking'>, serials: NonNullable<DirectEntry['serials']>) => {
  const n = entryRankOf(f);
  return (
    Number.isFinite(n) &&
    (serials.from === undefined || n >= serials.from) &&
    (serials.to === undefined || n <= serials.to)
  );
};

/** Index dans `f.phases` de la phase qui porte l'entrée `entry` (même objet, ou même contenu) */
function holderIndex(f: FormulaV2, entry: DirectEntry): number {
  const same = f.phases.findIndex(p => entriesOf(p).includes(entry));
  if (same >= 0) return same;
  const key = JSON.stringify(entry);
  return f.phases.findIndex(p => entriesOf(p).some(e => JSON.stringify(e) === key));
}

/** Tireurs classés par une phase antérieure à `index` (poules jouées, tableau arrêté clos) */
function engagedBefore(f: FormulaV2, index: number, ctx: EntryContext): Set<string> {
  const out = new Set<string>();
  for (let k = 0; k < index; k++)
    for (const row of ctx.phaseRanking(k) ?? []) out.add(row.fencer.id);
  return out;
}

/**
 * Nombre de places d'une entrée qui complète l'effectif (`ranks.fill`, docs/adr/0082) :
 * `target` de la phase qui la porte − entrées `initial` présentes − restants du tableau arrêté
 * qui précède cette phase ; 0 au moins. null : entrée sans `fill`, ou phase sans `target` ou sans
 * tableau arrêté avant elle (refusé par les contrôles de formule)
 */
export function fillCount(f: FormulaV2, entry: DirectEntry, ctx: EntryContext): number | null {
  if (!entry.ranks?.fill || entry.from === ENTRY_FROM_INITIAL) return null;
  const j = holderIndex(f, entry);
  const target = targetOf(f.phases[j]);
  const prev = f.phases[j - 1];
  if (j < 0 || target === undefined || prev?.kind !== 'tableau' || !prev.stopAt) return null;
  const frozen = frozenFillRows(f, entry, ctx);
  if (frozen) return frozen.length;
  const initial = new Set<string>();
  for (const e of entriesOf(f.phases[j])) {
    if (e.from !== ENTRY_FROM_INITIAL) continue;
    for (const row of entryRows(f, e, ctx))
      if (ctx.present(row.fencer.id)) initial.add(row.fencer.id);
  }
  return Math.max(0, target - initial.size - prev.stopAt);
}

/**
 * Plus grande borne de fin possible d'une entrée `fill` (docs/adr/0082) : `ranks.from` − 1 +
 * `target` − `stopAt` du tableau arrêté qui précède (aucune entrée `initial` présente). La coupe
 * de la phase source est au-delà : elle qualifie plus que `stopAt` + X tireurs. 0 : pas de `fill`
 */
export function fillBound(f: FormulaV2, entry: DirectEntry): number {
  if (!entry.ranks?.fill || entry.from === ENTRY_FROM_INITIAL) return 0;
  const j = holderIndex(f, entry);
  const target = targetOf(f.phases[j]);
  const prev = f.phases[j - 1];
  if (j < 0 || target === undefined || prev?.kind !== 'tableau' || !prev.stopAt) return 0;
  return entry.ranks.from - 1 + Math.max(0, target - prev.stopAt);
}

/**
 * Tireurs d'une entrée `fill` une fois clos le tableau arrêté qui précède sa phase : le nombre
 * est fixé à la coupe de la phase source (docs/adr/0082). Ce sont les tireurs de la source, à
 * partir de `ranks.from`, qui ne sont pas entrés dans ce tableau, placés avant le dernier de ses
 * entrants (au-delà : éliminés de la coupe). Un forfait d'une entrée `initial` après la coupe
 * ne change plus ces tireurs. null : tableau pas encore clos (nombre calculé)
 */
function frozenFillRows(f: FormulaV2, entry: DirectEntry, ctx: EntryContext): PoolRanking[] | null {
  const j = holderIndex(f, entry);
  const k = sourceIndex(f, entry);
  const stage = j > 0 && f.phases[j - 1]?.kind === 'tableau' ? ctx.phaseRanking(j - 1) : null;
  const source = k >= 0 ? ctx.phaseRanking(k) : null;
  if (!stage || !source) return null;
  const entered = new Set(stage.map(r => r.fencer.id));
  let last = -1;
  source.forEach((r, i) => {
    if (entered.has(r.fencer.id)) last = i;
  });
  const from = Math.max(0, (entry.ranks?.from ?? 1) - 1);
  return source.slice(from, Math.max(from, last)).filter(r => !entered.has(r.fencer.id));
}

/**
 * Dernière place d'une entrée `ranks` : `ranks.to`, ou celle que donne `fill` ; undefined :
 * jusqu'au dernier
 */
function entryEnd(f: FormulaV2, entry: DirectEntry, ctx: EntryContext): number | undefined {
  const fill = fillCount(f, entry, ctx);
  if (fill !== null) return (entry.ranks?.from ?? 1) - 1 + fill;
  return entry.ranks?.to;
}

/**
 * Lignes d'une entrée directe, dans l'ordre de sa source : plage `ranks` (bornée par `to` ou par
 * `fill`), ou numéros de série `serials` dans l'ordre d'entrée de l'épreuve, au plus `count`
 * (docs/adr/0082)
 */
export function entryRows(f: FormulaV2, entry: DirectEntry, ctx: EntryContext): PoolRanking[] {
  if (entry.from === ENTRY_FROM_INITIAL && entry.serials) {
    // Un tireur qui a joué une phase antérieure n'entre plus par son numéro de série : son
    // `ranking` est devenu un rang d'entrée de tour (docs/adr/0048, closePoolRound et clôture du
    // tableau arrêté), plus le numéro de série de l'épreuve
    const played = engagedBefore(f, holderIndex(f, entry), ctx);
    const rows = ctx.initial.filter(
      r => !played.has(r.fencer.id) && inSerials(r.fencer, entry.serials!)
    );
    return entry.count === undefined ? rows : rows.slice(0, Math.max(0, entry.count));
  }
  const source =
    entry.from === ENTRY_FROM_INITIAL
      ? ctx.initial
      : sourceIndex(f, entry) >= 0
        ? ctx.phaseRanking(sourceIndex(f, entry))
        : null;
  if (!source || !entry.ranks) return [];
  const frozen = entry.ranks.fill ? frozenFillRows(f, entry, ctx) : null;
  if (frozen) return frozen;
  const from = Math.max(0, entry.ranks.from - 1);
  const to = entryEnd(f, entry, ctx);
  if (to !== undefined && to <= from) return [];
  const bounded = boundaryCut(entry, to, source, ctx);
  if (bounded) return bounded.qualified.slice(from);
  return source.slice(from, to === undefined ? undefined : Math.max(from, to));
}

/**
 * Coupe à la borne de fin `to` d'une entrée `from: <phase>` réglée par `ties` (docs/adr/0049) :
 * 'initial_ranking' (rang d'entrée), 'barrage' (ordre du barrage clos ; sans lui, tous les ex
 * aequo restent et le barrage est en attente). null : coupe par position.
 */
function boundaryCut(
  entry: DirectEntry,
  to: number | undefined,
  source: PoolRanking[],
  ctx: EntryContext
) {
  if (entry.from === ENTRY_FROM_INITIAL || to === undefined) return null;
  if (entry.ties !== 'initial_ranking' && entry.ties !== 'barrage') return null;
  const order = closedBarrageOrder(ctx.barrages ?? [], entry.from);
  return cutAtBar(source, to, entry.ties, undefined, undefined, order);
}

/**
 * Barrage en attente à la borne d'une entrée directe (docs/adr/0049) : ex aequo au-delà des
 * places, sans barrage clos qui les départage ; null : rien à départager
 */
export function entryBarrage(
  f: FormulaV2,
  entry: DirectEntry,
  ctx: EntryContext
): PendingBarrage | null {
  if (entry.ties !== 'barrage') return null;
  const k = sourceIndex(f, entry);
  const source = k >= 0 ? ctx.phaseRanking(k) : null;
  const to = entryEnd(f, entry, ctx);
  const cut = source && (to === undefined || to > 0) ? boundaryCut(entry, to, source, ctx) : null;
  const tied = cut?.tiedAtBar;
  if (!tied) return null;
  return barrageResolves(ctx.barrages ?? [], entry.from, tied)
    ? null
    : {
        phase: entry.from,
        bar: tied.rank,
        places: tied.places,
        fencerIds: tied.fencerIds,
        entry: true,
      };
}

/** Premier barrage en attente aux bornes des entrées directes de la formule ; null : aucun */
export function pendingEntryBarrage(
  f: FormulaV2 | undefined,
  ctx: EntryContext
): PendingBarrage | null {
  if (!f) return null;
  for (const p of f.phases)
    for (const entry of entriesOf(p)) {
      const pending = entryBarrage(f, entry, ctx);
      if (pending) return pending;
    }
  return null;
}

/** Entrants d'une phase, hors qualifiés de la phase précédente */
export interface PhaseEntrants {
  /** Blocs d'entrées directes présentes, dans l'ordre de `entries` ; rang de la source */
  blocks: PoolRanking[][];
  /**
   * Tireurs à écarter des qualifiés de la phase précédente : entrées directes de la phase, et
   * tireurs réservés à une phase ultérieure qu'ils rejoignent directement
   */
  excluded: Set<string>;
  /** Effectif cible : qualifiés à prendre dans la phase précédente ; undefined : selon la règle */
  qualifierCount?: number;
}

/**
 * Entrants de la phase d'index `index` (ADR-0048) : blocs d'entrées directes, tireurs écartés
 * des qualifiés (entrées de la phase, réservés d'une phase ultérieure dont la source est déjà
 * jouée ou est le rang d'entrée), qualifiés pris selon l'effectif cible
 */
export function phaseEntrants(f: FormulaV2, index: number, ctx: EntryContext): PhaseEntrants {
  const excluded = new Set<string>();
  const blocks: PoolRanking[][] = [];
  for (const entry of entriesOf(f.phases[index])) {
    const block: PoolRanking[] = [];
    for (const row of entryRows(f, entry, ctx)) {
      const id = row.fencer.id;
      if (excluded.has(id)) continue;
      excluded.add(id);
      if (ctx.present(id)) block.push(row);
    }
    blocks.push(block);
  }
  for (let j = index + 1; j < f.phases.length; j++) {
    for (const entry of entriesOf(f.phases[j])) {
      const k = sourceIndex(f, entry);
      if (entry.from !== ENTRY_FROM_INITIAL && !(k >= 0 && k < index)) continue;
      for (const row of entryRows(f, entry, ctx)) excluded.add(row.fencer.id);
    }
  }
  const target = targetOf(f.phases[index]);
  const direct = blocks.reduce((n, b) => n + b.length, 0);
  // Entrée qui complète l'effectif (docs/adr/0082) : la phase précédente donne son effectif fixe
  const fills = entriesOf(f.phases[index]).some(e => !!e.ranks?.fill);
  return {
    blocks,
    excluded,
    ...(target !== undefined && !fills ? { qualifierCount: Math.max(0, target - direct) } : {}),
  };
}

/**
 * Tireurs classés par la phase d'index `index` et qui rejoignent directement une phase
 * ultérieure (entrée `from` cette phase) : jamais éliminés par sa coupe
 */
export function directFromPhase(f: FormulaV2, index: number, ctx: EntryContext): Set<string> {
  const out = new Set<string>();
  const id = f.phases[index]?.id;
  if (!id) return out;
  for (let j = index + 1; j < f.phases.length; j++) {
    for (const entry of entriesOf(f.phases[j])) {
      if (entry.from !== id) continue;
      for (const row of entryRows(f, entry, ctx)) out.add(row.fencer.id);
    }
  }
  return out;
}

/** Qualifiés de la phase précédente retenus : tireurs écartés retirés (entrées directes, réservés) */
export const entrantQualifiers = (qualifiers: PoolRanking[], plan: PhaseEntrants): PoolRanking[] =>
  qualifiers.filter(r => !plan.excluded.has(r.fencer.id));

/**
 * Ordre d'entrée de la phase (ADR-0048) : blocs à la suite (entrées directes, puis qualifiés),
 * chacun à son classement ; rangs renumérotés depuis 1, ex aequo gardés dans un bloc
 */
export function composeEntryRanking(blocks: readonly PoolRanking[][]): PoolRanking[] {
  const out: PoolRanking[] = [];
  for (const block of blocks) {
    const offset = out.length;
    const sorted = [...block].sort((a, b) => a.rank - b.rank);
    let prev = NaN;
    let tie = 0;
    sorted.forEach((r, i) => {
      if (r.rank !== prev) {
        tie = i;
        prev = r.rank;
      }
      out.push({ ...r, rank: offset + tie + 1 });
    });
  }
  return out;
}

/**
 * Ordre d'entrée d'une phase à entrées directes : blocs, puis qualifiés retenus (écartés retirés ;
 * effectif cible : les premiers éligibles)
 */
export function phaseEntryRanking(plan: PhaseEntrants, qualifiers: PoolRanking[]): PoolRanking[] {
  let kept = entrantQualifiers(qualifiers, plan);
  if (plan.qualifierCount !== undefined)
    kept = kept.filter(r => isTableauEligible(r.fencer)).slice(0, plan.qualifierCount);
  return composeEntryRanking([...plan.blocks, kept]);
}

/** Entrées d'un tableau (ADR-0048) : entrants hors qualifiés, qualifiés d'un tableau arrêté */
export interface TableauEntries {
  plan: PhaseEntrants;
  /**
   * Tableau qui suit un tableau arrêté : ses restants, par rang d'entrée dans ce tableau, à la
   * place du classement général (qualifiés de la phase précédente, ADR-0037)
   */
  qualifiers?: PoolRanking[];
}

/**
 * Le tableau à tirer après `closedStages` tableaux arrêtés clos a-t-il des entrées directes, ou
 * suit-il un tableau arrêté ? (ordre d'entrée en blocs, ADR-0048)
 */
export function isEntryTableau(f: FormulaV2 | undefined, closedStages: number): boolean {
  if (!f) return false;
  const index = tableauPhaseIndex(f, closedStages);
  if (index < 0) return false;
  return hasDirectEntries(f) || f.phases[index - 1]?.kind === 'tableau';
}

/**
 * Entrées du tableau à tirer après `closedStages` tableaux arrêtés clos (ADR-0048) ; undefined :
 * tableau habituel (qualifiés selon la règle, classement général)
 */
export function tableauEntriesOf(input: {
  formula: FormulaV2 | undefined;
  closedStages: number;
  ctx: EntryContext;
  overallRanking: PoolRanking[];
  stages: readonly TableauStageRecord[];
}): TableauEntries | undefined {
  const f = input.formula;
  if (!f || !isEntryTableau(f, input.closedStages)) return undefined;
  const index = tableauPhaseIndex(f, input.closedStages);
  const stage = input.stages[input.closedStages - 1];
  const afterStage = f.phases[index - 1]?.kind === 'tableau' && !!stage;
  return {
    plan: phaseEntrants(f, index, input.ctx),
    ...(afterStage ? { qualifiers: rankingAfterStage(input.overallRanking, stage) } : {}),
  };
}

/**
 * Ordre d'entrée d'un tableau tiré, relu sur ses matchs (`seedA`, `seedB`, ADR-0048) : classement
 * des éliminés d'un même tour sans relire les entrées directes. `rows` : lignes connues (poules).
 */
export function drawnEntryRanking(
  matches: readonly TableauMatch[],
  rows: readonly PoolRanking[]
): PoolRanking[] {
  const seeds = entrySeeds([...matches]);
  const byId = new Map(rows.map(r => [r.fencer.id, r]));
  const fencers = new Map<string, Fencer>();
  for (const m of matches) {
    if (m.fencerA) fencers.set(m.fencerA.id, m.fencerA);
    if (m.fencerB) fencers.set(m.fencerB.id, m.fencerB);
  }
  return [...seeds.entries()]
    .sort((a, b) => a[1] - b[1])
    .map(([id, seed]) => {
      const row = byId.get(id);
      return row ? { ...row, rank: seed } : entryRow(fencers.get(id)!, seed);
    });
}

/**
 * Tireurs du tour de poules `round` (1 = 1er) d'une formule à entrées directes (ADR-0048) :
 * entrées directes en tête (blocs), puis qualifiés de la phase précédente ; réservés d'une phase
 * ultérieure écartés ; rang = ordre d'entrée (serpentin). Premier tour sans entrée directe :
 * tireurs réservés seulement écartés, rang d'entrée inchangé. null : formule sans entrée
 * directe (tirage habituel).
 */
export function poolRoundEntrants(input: {
  formula: FormulaV2 | undefined;
  round: number;
  /** Tireurs pointés */
  candidates: Fencer[];
  ctx: EntryContext;
  /** Qualifiés de la phase précédente, dans l'ordre (tour suivant) ; null : premier tour */
  qualifiers: PoolRanking[] | null;
}): Fencer[] | null {
  const f = input.formula;
  if (!f || !hasDirectEntries(f)) return null;
  const index = poolPhaseIndex(f, input.round);
  if (index < 0) return null;
  const plan = phaseEntrants(f, index, input.ctx);
  // Premier tour : tireurs libres dans l'ordre d'entrée de l'épreuve (ex aequo et non classés
  // tirés au gel, o.68.1), pas dans l'ordre d'inscription
  const free = inOrderOf(
    input.candidates.filter(c => !plan.excluded.has(c.id)),
    input.ctx.initial.map(r => r.fencer.id)
  );
  if (
    !input.qualifiers &&
    plan.blocks.every(b => b.length === 0) &&
    plan.qualifierCount === undefined
  )
    return free;
  const known = new Set(input.candidates.map(c => c.id));
  const qualifiers = (input.qualifiers ?? free.map((c, i) => entryRow(c, i + 1))).filter(r =>
    known.has(r.fencer.id)
  );
  const ranking = phaseEntryRanking(plan, qualifiers);
  const order = new Map(ranking.map((r, i) => [r.fencer.id, i]));
  return input.candidates
    .filter(c => order.has(c.id))
    .sort((a, b) => order.get(a.id)! - order.get(b.id)!)
    .map((c, i) => ({ ...c, ranking: i + 1 }));
}

/**
 * Entrées directes des phases qui suivent le dernier des `closedStages` tableaux arrêtés clos
 * (ADR-0048) : classées au classement final avec les tireurs de ces phases
 */
export function directEntrantsAfterStages(
  f: FormulaV2 | undefined,
  closedStages: number,
  ctx: EntryContext
): Set<string> {
  const out = new Set<string>();
  if (!f || closedStages <= 0 || !hasDirectEntries(f)) return out;
  const at = tableauPhaseIndex(f, closedStages - 1);
  if (at < 0) return out;
  for (let j = at + 1; j < f.phases.length; j++)
    for (const entry of entriesOf(f.phases[j]))
      for (const row of entryRows(f, entry, ctx)) out.add(row.fencer.id);
  return out;
}

/** Taille approchée d'une entrée par numéros de série, sans tireurs (simulation) : au plus `count` */
const serialsSize = (e: DirectEntry): number =>
  e.count ??
  (e.serials?.to !== undefined ? Math.max(0, e.serials.to - (e.serials.from ?? 1) + 1) : 0);

/**
 * Entrées de la phase d'index `index` en plages de places, pour la simulation de la formule (sans
 * tireurs, docs/adr/0082) : numéros de série comptés comme `count` places de l'ordre d'entrée ;
 * complément de l'effectif borné par `target` − entrées `initial` − restants du tableau arrêté
 * qui précède
 */
export function simulationEntriesOf(
  f: FormulaV2,
  index: number
): Array<{ from: string; ranks: { from: number; to?: number } }> {
  const entries = entriesOf(f.phases[index]);
  const initialSize = entries
    .filter(e => e.from === ENTRY_FROM_INITIAL)
    .reduce(
      (n, e) =>
        n +
        (e.serials
          ? serialsSize(e)
          : e.ranks?.to !== undefined
            ? e.ranks.to - e.ranks.from + 1
            : 0),
      0
    );
  const prev = f.phases[index - 1];
  const target = targetOf(f.phases[index]);
  return entries.map(e => {
    if (e.serials) return { from: e.from, ranks: { from: 1, to: serialsSize(e) } };
    const from = e.ranks?.from ?? 1;
    if (e.ranks?.fill) {
      const fixed = prev?.kind === 'tableau' && prev.stopAt ? prev.stopAt : 0;
      const n = Math.max(0, (target ?? 0) - initialSize - fixed);
      return { from: e.from, ranks: { from, to: from - 1 + n } };
    }
    return {
      from: e.from,
      ranks: { from, ...(e.ranks?.to !== undefined ? { to: e.ranks.to } : {}) },
    };
  });
}
