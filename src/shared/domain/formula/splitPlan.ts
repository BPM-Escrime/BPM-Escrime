/**
 * BPM - Escrime - Répartition d'une scission entre ses branches (#2013 étape E2, ADR-0039)
 * Entrée : classement de la phase qui précède la scission, dans l'ordre. Par sexe et par
 * catégorie : champ du tireur ; par rang : chaque branche prend dans l'ordre son nombre ou son
 * pourcentage de l'effectif entrant, ex aequo à la borne coupés comme la qualification
 * (`cutAtBar`, docs/adr/0040), la dernière prend le reste ; manuelle : affectations de l'écran.
 * Domaine pur.
 * Licensed under GPL-3.0
 */

import { rankAfterStages, type TableauStageRecord } from '../tableau/tableauStage';
import { placeAbandonLast, type AbandonLastPlacement } from '../ranking/abandonLast';
import type { Fencer, PoolRanking, TiesAtBar } from '../../types';
import { cutAtBar, getAdvancementCount, type TiedAtBar } from '../ranking/advancement';
import type { SplitBranch, SplitPhase } from './formulaV2';

/** Affectation manuelle d'un tireur à une branche (libellé) */
export interface SplitAssignment {
  fencerId: string;
  branch: string;
}

export interface SplitPlanBranch {
  label: string;
  /** Tireurs de la branche dans l'ordre, rangs renumérotés depuis 1, égalités gardées */
  rows: PoolRanking[];
}

export interface SplitPlan {
  branches: SplitPlanBranch[];
  /** Tireurs sans valeur pour le critère (sexe, catégorie, affectation) : aucune branche */
  missing: string[];
  /** Par rang : ex aequo à une borne au-delà du nombre de la branche (docs/adr/0040) */
  tiedAtBar: TiedAtBar[];
}

/** Scission faite, gardée dans l'état de session de l'épreuve d'origine (ADR-0039) */
export interface SplitHistoryEntry {
  label: string;
  competitionId: string;
  fencerIds: string[];
}

/** Rangs renumérotés depuis 1 ; deux rangs égaux restent égaux */
export function renumberRanks(rows: PoolRanking[]): PoolRanking[] {
  let prev = NaN;
  let start = 0;
  return rows.map((r, i) => {
    if (r.rank !== prev) {
      start = i;
      prev = r.rank;
    }
    return { ...r, rank: start + 1 };
  });
}

/** Branche d'un tireur selon le critère sexe, catégorie ou manuel ; -1 : aucune */
function branchIndexOf(
  split: SplitPhase,
  row: PoolRanking,
  assigned: ReadonlyMap<string, string>
): number {
  const f = row.fencer;
  const match = (b: SplitBranch): boolean => {
    if (split.criterion === 'gender') return !!f.gender && b.gender === f.gender;
    if (split.criterion === 'category')
      return !!f.category && (b.categories ?? []).includes(f.category);
    return assigned.get(f.id) === b.label;
  };
  return split.branches.findIndex(match);
}

/**
 * Répartition par rang : nombre ou pourcentage de l'effectif entrant, la dernière le reste.
 * Ex aequo à la borne : coupe du domaine (`cutAtBar`, docs/adr/0040) selon `take.ties` de la
 * branche, ou `ties` de la commande qui prime.
 */
function byRank(
  ranking: PoolRanking[],
  branches: SplitBranch[],
  ties: TiesAtBar | undefined,
  random: (() => number) | undefined,
  barrageOrder?: readonly string[]
): { rows: PoolRanking[][]; tiedAtBar: TiedAtBar[] } {
  const total = ranking.length;
  let left = ranking;
  const tiedAtBar: TiedAtBar[] = [];
  const rows = branches.map((b, i) => {
    if (i === branches.length - 1) return left;
    const count = Math.min(getAdvancementCount(total, b.take) ?? left.length, left.length);
    const cut = cutAtBar(left, count, ties ?? b.take?.ties, undefined, random, barrageOrder);
    if (cut.tiedAtBar) tiedAtBar.push(cut.tiedAtBar);
    left = cut.eliminated;
    return cut.qualified;
  });
  return { rows, tiedAtBar };
}

/**
 * Répartit le classement entre les branches de la scission. Ordre gardé dans chaque branche ;
 * un tireur sans valeur pour le critère (ou non affecté, en manuel) va dans `missing`.
 */
export function planSplit(
  ranking: PoolRanking[],
  split: SplitPhase,
  assignments: readonly SplitAssignment[] = [],
  ties?: TiesAtBar,
  /** Hasard injecté pour le tirage au sort des ex aequo ('draw') */
  random?: () => number,
  /** Ordre du barrage clos (docs/adr/0049) */
  barrageOrder?: readonly string[]
): SplitPlan {
  const ordered = [...ranking].sort((a, b) => a.rank - b.rank);
  if (split.criterion === 'rank') {
    const { rows, tiedAtBar } = byRank(ordered, split.branches, ties, random, barrageOrder);
    return {
      branches: rows.map((r, i) => ({ label: split.branches[i].label, rows: renumberRanks(r) })),
      missing: [],
      tiedAtBar,
    };
  }
  const assigned = new Map(assignments.map(a => [a.fencerId, a.branch]));
  const buckets: PoolRanking[][] = split.branches.map(() => []);
  const missing: string[] = [];
  for (const row of ordered) {
    const i = branchIndexOf(split, row, assigned);
    if (i < 0) missing.push(row.fencer.id);
    else buckets[i].push(row);
  }
  return {
    branches: split.branches.map((b, i) => ({ label: b.label, rows: renumberRanks(buckets[i]) })),
    missing,
    tiedAtBar: [],
  };
}

/** Historique de scission lu dans l'état de session (absent, mal formé : aucun) */
export const splitHistoryOf = (raw: unknown): SplitHistoryEntry[] =>
  Array.isArray(raw)
    ? (raw as SplitHistoryEntry[]).filter(
        e =>
          !!e &&
          typeof e.label === 'string' &&
          typeof e.competitionId === 'string' &&
          Array.isArray(e.fencerIds)
      )
    : [];

/**
 * Inscrits de l'épreuve d'origine après une scission (Q6, ADR-0039) : sans les tireurs passés
 * dans une branche, publiés par les filles. Liste d'appel des exports (XML, GREG, FTP, #2719).
 */
export function fencersWithoutSplit<F extends Pick<Fencer, 'id'>>(
  fencers: readonly F[],
  history: readonly SplitHistoryEntry[]
): F[] {
  if (history.length === 0) return [...fencers];
  const gone = new Set(history.flatMap(h => h.fencerIds));
  return fencers.filter(f => !gone.has(f.id));
}

/**
 * Classement de l'épreuve d'origine après une scission (Q6, ADR-0039 ; Q5 d'ADR-0037 amendée) :
 * les tireurs passés dans une branche sont classés dans les filles ; restent les autres, rangs
 * renumérotés depuis 1, égalités gardées. À passer ensuite à `rankAfterStages` : éliminés du
 * tableau arrêté, puis des poules.
 */
export function rankingWithoutSplit(
  ranking: PoolRanking[],
  history: readonly SplitHistoryEntry[]
): PoolRanking[] {
  if (history.length === 0) return ranking;
  const gone = new Set(history.flatMap(h => h.fencerIds));
  return renumberRanks(ranking.filter(r => !gone.has(r.fencer.id)));
}

/**
 * Classement final de l'épreuve d'origine (écran, CSV, XML, PDF) : sans les tireurs passés dans
 * une branche (classés dans les filles, ADR-0039), puis éliminés du tableau arrêté avant les
 * éliminés des poules (Q5 d'ADR-0037) ; abandon d'un tireur issu d'une phase antérieure classé
 * dernier des tireurs de sa phase (docs/adr/0083).
 */
export function originFinalRanking(
  ranking: PoolRanking[],
  stages: TableauStageRecord[],
  history: readonly SplitHistoryEntry[],
  /** Entrées directes d'une phase qui suit le dernier tableau arrêté (docs/adr/0048) */
  laterIds?: ReadonlySet<string>,
  /** Tours `abandonLast` et leurs tireurs concernés (`abandonLastPlacements`, docs/adr/0083) */
  abandonLast: readonly AbandonLastPlacement[] = []
): { ranking: PoolRanking[]; eliminatedAt: Map<string, string> } {
  const staged = rankAfterStages(rankingWithoutSplit(ranking, history), stages, laterIds);
  if (abandonLast.length === 0) return staged;
  return { ...staged, ranking: placeAbandonLast(staged.ranking, abandonLast) };
}

/** Branche dans la simulation de la formule : effectif connu (rang) ou selon les tireurs */
export interface SplitSimulationBranch {
  label: string;
  /** Rang : effectif prévu ; sexe, catégorie, manuelle : null (dépend des tireurs inscrits) */
  fencers: number | null;
}

/**
 * Simulation de la scission (éditeur de formule) : effectif de chaque branche pour `entrants`
 * tireurs. Par rang : nombre ou pourcentage de l'effectif entrant, dans l'ordre, la dernière
 * prend le reste (ex aequo ignorés). Autres critères : effectif inconnu avant l'épreuve.
 */
export function simulateSplit(split: SplitPhase, entrants: number): SplitSimulationBranch[] {
  if (split.criterion !== 'rank') {
    return split.branches.map(b => ({ label: b.label, fencers: null }));
  }
  let left = Math.max(0, entrants);
  return split.branches.map((b, i) => {
    const last = i === split.branches.length - 1;
    const n = last ? left : Math.min(left, getAdvancementCount(entrants, b.take) ?? left);
    left -= n;
    return { label: b.label, fencers: n };
  });
}
