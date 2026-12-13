/**
 * BPM - Escrime - Passage au tour de poules suivant (#2013 étape C, ADR-0036, Q4)
 * Classement qui qualifie et répartit le tour suivant : celui du tour terminé (défaut,
 * comportement historique) ou le cumul de tous les tours joués. Nombre de qualifiés : règle de
 * qualification du tour dans la formule v2, sinon réglages historiques. Classement de clôture
 * d'un tour (`ranking`, tour seul ou cumul des tours, #2735) et classement général multi-tours
 * qui en découle : entrée au tableau, scission, classement final. Domaine pur.
 * Licensed under GPL-3.0
 */

import type { CompetitionSettings, Pool, PoolRanking, TiesAtBar, Weapon } from '../../types';
import {
  getActiveFormula,
  getAdvancementCount,
  getPoolRoundAdvancement,
} from '../../utils/customFormulaSettings';
import { computeOverallRankingFor } from '../../utils/poolOrchestration';
import { getRoundQualifierCount, mergeRoundRankings } from '../../utils/poolRounds';
import { phaseSettings, type FormulaV2 } from '../formula/formulaV2';

/** Classement d'un tour de poules (domaine : point d'entrée unique pour les autres règles) */
export function roundRanking(pools: Pool[], isLaserSabre: boolean): PoolRanking[] {
  return computeOverallRankingFor(pools, isLaserSabre);
}

/**
 * Cumul des tours : victoires, matchs et touches additionnés sur tous les tours joués, pour les
 * tireurs du tour terminé. Rang : ratio V/M, puis indice, puis touches données (Sabre Laser :
 * points Quest d'abord). Égalité parfaite : même rang.
 */
export function cumulativeRanking(
  history: Pool[][],
  current: Pool[],
  isLaserSabre: boolean
): PoolRanking[] {
  const last = computeOverallRankingFor(current, isLaserSabre);
  const totals = new Map(
    last.map(r => [
      r.fencer.id,
      {
        ...r,
        victories: 0,
        defeats: 0,
        matchesPlayed: 0,
        touchesScored: 0,
        touchesReceived: 0,
        questPoints: 0,
      },
    ])
  );
  for (const round of [...history, current]) {
    for (const r of computeOverallRankingFor(round, isLaserSabre)) {
      const t = totals.get(r.fencer.id);
      if (!t) continue;
      t.victories += r.victories;
      t.defeats += r.defeats;
      t.matchesPlayed += r.matchesPlayed;
      t.touchesScored += r.touchesScored;
      t.touchesReceived += r.touchesReceived;
      t.questPoints = (t.questPoints ?? 0) + (r.questPoints ?? 0);
    }
  }
  const rows = [...totals.values()].map(t => ({
    ...t,
    index: t.touchesScored - t.touchesReceived,
    ratio: t.matchesPlayed > 0 ? t.victories / t.matchesPlayed : 0,
  }));
  const key = (r: PoolRanking) =>
    isLaserSabre
      ? [r.questPoints ?? 0, r.index, r.touchesScored]
      : [r.ratio, r.index, r.touchesScored];
  rows.sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i++) if (kb[i] !== ka[i]) return kb[i] - ka[i];
    return 0;
  });
  let rank = 0;
  return rows.map((r, i) => {
    const prev = rows[i - 1];
    if (!prev || key(prev).some((v, j) => v !== key(r)[j])) rank = i + 1;
    return { ...r, rank };
  });
}

/** Réglages du tour `round` (0 = 1er) dans la formule ; undefined : pas de tour de poules */
const poolPhaseOf = (formula: FormulaV2 | undefined, round: number) =>
  formula?.phases.some(p => p.kind === 'pool')
    ? phaseSettings(formula, { kind: 'pool', round })
    : undefined;

/**
 * Classement de clôture du tour `round` (0 = 1er) : tour seul (défaut), ou cumul des tours joués
 * si le tour a `ranking: 'cumulative'` (ADR-0036 amendée le 2026-12-12, #2735). `before` : tours
 * joués avant lui, le plus ancien en premier.
 */
export function closingRanking(input: {
  formula: FormulaV2 | undefined;
  round: number;
  pools: Pool[];
  before: Pool[][];
  isLaserSabre: boolean;
}): PoolRanking[] {
  return poolPhaseOf(input.formula, input.round)?.ranking === 'cumulative'
    ? cumulativeRanking(input.before, input.pools, input.isLaserSabre)
    : computeOverallRankingFor(input.pools, input.isLaserSabre);
}

/**
 * Classement général des poules (#1051, #2735) : classement de clôture du dernier tour, puis
 * éliminés des tours précédents, chacun dans l'ordre de clôture de son tour. Écran et moteur
 * (overallRanking de la session : entrée au tableau, scission, classement final).
 * `current` : poules du tour en cours (vide : tour clos, pas encore tiré).
 */
export function overallPoolRanking(input: {
  formula: FormulaV2 | undefined;
  current: Pool[];
  history: Pool[][];
  isLaserSabre: boolean;
}): PoolRanking[] {
  const all = [...input.history, input.current];
  const rounds = all
    .map((pools, round) => ({ pools, round }))
    .filter(r => r.pools.length > 0)
    .map(({ pools, round }) =>
      closingRanking({
        formula: input.formula,
        round,
        pools,
        before: all.slice(0, round),
        isLaserSabre: input.isLaserSabre,
      })
    );
  if (rounds.length <= 1) return rounds[0] ?? [];
  return mergeRoundRankings(rounds);
}

export interface NextRoundPlan {
  /** Classement qui qualifie et répartit le tour suivant */
  ranking: PoolRanking[];
  /** Nombre de qualifiés (undefined : tous) */
  qualifierCount: number | undefined;
  /** Ex aequo à la barre (formule v2, docs/adr/0040) ; absent : tous retenus */
  ties?: TiesAtBar;
  seeding: 'previous_round' | 'cumulative';
}

/** Classement et qualifiés à la clôture du tour `round` (1 = 1er) — moteur et écran */
export function nextRoundPlan(input: {
  weapon: Weapon;
  settings?: Partial<CompetitionSettings>;
  round: number;
  pools: Pool[];
  history: Pool[][];
  isLaserSabre: boolean;
}): NextRoundPlan {
  const formula = input.settings?.formula;
  const phase = poolPhaseOf(formula, input.round - 1);
  // Répartition : réglage du tour **suivant** (comment il est réparti) ; qualifiés : tour terminé
  const next = poolPhaseOf(formula, input.round);
  const seeding = next?.seeding ?? 'previous_round';
  // Coupe par cumul : tour classé par cumul (#2735) ou tour suivant réparti par cumul (Q4)
  const ranking =
    seeding === 'cumulative' || phase?.ranking === 'cumulative'
      ? cumulativeRanking(input.history, input.pools, input.isLaserSabre)
      : computeOverallRankingFor(input.pools, input.isLaserSabre);
  if (phase) {
    return {
      ranking,
      qualifierCount: getAdvancementCount(ranking.length, phase.qualification),
      ties: phase.qualification.ties,
      seeding,
    };
  }
  const custom = getActiveFormula(input.weapon, input.settings);
  return {
    ranking,
    qualifierCount: custom
      ? getAdvancementCount(ranking.length, getPoolRoundAdvancement(custom, input.round - 1))
      : getRoundQualifierCount(input.settings?.poolRoundQualifiers, input.round + 1),
    ties: custom ? getPoolRoundAdvancement(custom, input.round - 1)?.ties : undefined,
    seeding,
  };
}
