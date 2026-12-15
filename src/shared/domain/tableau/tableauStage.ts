/**
 * BPM - Escrime - Tableau arrêté quand il reste N tireurs (#2013 étape D2, ADR-0037)
 * Le tableau est construit comme d'habitude ; seuls les tours où il reste plus de N tireurs se
 * jouent. À l'arrêt, les N restants passent à la phase suivante dans l'ordre de leur rang
 * d'entrée ; les éliminés sont classés par tour atteint (le plus loin devant), puis par rang
 * d'entrée (Q5). Domaine pur.
 * Licensed under GPL-3.0
 */

import type { Fencer, Pool, PoolRanking } from '../../types';
import type { TableauMatch } from './tableauTypes';
import type { TableauDrawState } from './tableauDraw';
import { phaseSettings, type FormulaV2 } from '../formula/formulaV2';
import { closingRanking, cumulativeRanking, roundRanking } from '../pools/roundSeeding';
import { formulaSegment } from '../formula/formulaSteps';

/** Matchs joués avant l'arrêt : tours où il reste plus de `stopAt` tireurs */
export const stageMatches = (matches: TableauMatch[], stopAt: number): TableauMatch[] =>
  matches.filter(m => m.round > stopAt);

/** Tous les matchs avant l'arrêt sont décidés (vainqueur, ou exempt) */
export const isStageDone = (matches: TableauMatch[], stopAt: number): boolean => {
  const played = stageMatches(matches, stopAt);
  return played.length > 0 && played.every(m => m.isBye || !!m.winner);
};

/** Rang d'entrée de chaque tireur (seedA / seedB posés au tirage, #1996) */
export function entrySeeds(matches: TableauMatch[]): Map<string, number> {
  const seeds = new Map<string, number>();
  for (const m of matches) {
    if (m.fencerA && m.seedA != null && !seeds.has(m.fencerA.id)) seeds.set(m.fencerA.id, m.seedA);
    if (m.fencerB && m.seedB != null && !seeds.has(m.fencerB.id)) seeds.set(m.fencerB.id, m.seedB);
  }
  return seeds;
}

export interface StageOutcome {
  /** N restants, par rang d'entrée : ordre d'entrée dans la phase suivante */
  qualified: Fencer[];
  /** Éliminés, du mieux classé au moins bien : tour atteint, puis rang d'entrée */
  eliminated: Array<{ fencer: Fencer; round: number; seed: number }>;
}

/**
 * Issue de l'étape : refusée (null) tant qu'un match avant l'arrêt n'est pas décidé.
 * `round` d'un éliminé : taille du tour où il a perdu (32, 16…).
 */
export function closeStage(matches: TableauMatch[], stopAt: number): StageOutcome | null {
  if (!isStageDone(matches, stopAt)) return null;
  const seeds = entrySeeds(matches);
  const seedOf = (f: Fencer) => seeds.get(f.id) ?? Number.MAX_SAFE_INTEGER;
  const eliminated: StageOutcome['eliminated'] = [];
  const winners = new Set<string>();
  const played = stageMatches(matches, stopAt);
  // Tours dans l'ordre (le plus grand d'abord) : le vainqueur d'un tour avance au suivant
  for (const m of [...played].sort((a, b) => b.round - a.round)) {
    if (!m.winner) continue;
    winners.add(m.winner.id);
    const loser = m.fencerA?.id === m.winner.id ? m.fencerB : m.fencerA;
    if (loser && !m.isBye) eliminated.push({ fencer: loser, round: m.round, seed: seedOf(loser) });
  }
  // Restants : vainqueurs du dernier tour joué (round = 2 × stopAt, ou plus petit tour joué)
  const lastRound = Math.min(...played.map(m => m.round));
  const qualified = played
    .filter(m => m.round === lastRound && m.winner)
    .map(m => m.winner as Fencer)
    .sort((a, b) => seedOf(a) - seedOf(b));
  eliminated.sort((a, b) => a.round - b.round || a.seed - b.seed);
  return { qualified, eliminated };
}

/** Étape close gardée dans l'état de session (`stageHistory`, ADR-0037) */
export interface TableauStageRecord {
  kind: 'tableau';
  stopAt: number;
  matches: TableauMatch[];
  /** Éliminés dans l'ordre du classement (Q5) ; `round` : tour où le tireur a perdu */
  eliminated: Array<{ fencerId: string; round: number; seed: number }>;
  /** Tirage du tableau clos (docs/adr/0045) : gardé avec l'étape, effacé avec le tableau seulement */
  draw?: TableauDrawState;
}

/** Étapes « tableau » closes d'un état de session (absent, mal formé : aucune) */
export const tableauStagesOf = (stageHistory: unknown): TableauStageRecord[] =>
  Array.isArray(stageHistory)
    ? (stageHistory as TableauStageRecord[]).filter(
        s => s?.kind === 'tableau' && Array.isArray(s.eliminated) && Array.isArray(s.matches)
      )
    : [];

/**
 * Tireurs entrés dans un tableau arrêté clos (#1957) : qualifiés du tour de poules qui le précède,
 * même s'ils y ont été éliminés (export XML, ADR-0076 décision 6)
 */
export const tableauStageEntrantIds = (stages: readonly TableauStageRecord[]): string[] => [
  ...new Set(
    stages.flatMap(s =>
      s.matches.flatMap(m => [m.fencerA?.id, m.fencerB?.id]).filter((id): id is string => !!id)
    )
  ),
];

/** Libellé « éliminé à » d'un tireur sorti d'un tableau arrêté */
export const stageEliminatedAt = (round: number): string => `Tableau de ${round}`;

/**
 * Classement final d'une épreuve dont un tableau a été arrêté (Q5, ADR-0037) : les restants
 * selon la phase suivante (ordre du classement reçu), puis les éliminés du tableau arrêté
 * (tour atteint, puis rang d'entrée), puis les autres (éliminés des poules, ordre reçu). Rangs
 * renumérotés, égalités gardées. Sans étape close : classement inchangé.
 */
export function rankAfterStages(
  ranking: PoolRanking[],
  stages: TableauStageRecord[],
  /**
   * Entrées directes d'une phase qui suit le dernier tableau arrêté (docs/adr/0048) : classées
   * avec les restants (phase atteinte), devant les éliminés des phases d'avant
   */
  laterIds: ReadonlySet<string> = new Set()
): { ranking: PoolRanking[]; eliminatedAt: Map<string, string> } {
  const eliminatedAt = new Map<string, string>();
  if (stages.length === 0) return { ranking, eliminatedAt };
  const byId = new Map(ranking.map(r => [r.fencer.id, r]));
  // Étape la plus récente d'abord : ses éliminés sont allés le plus loin
  const stageOut: Array<{ row: PoolRanking; key: string }> = [];
  const out = new Set<string>();
  [...stages].reverse().forEach((stage, s) => {
    for (const e of stage.eliminated) {
      const row = byId.get(e.fencerId);
      if (!row || out.has(e.fencerId)) continue;
      out.add(e.fencerId);
      // Même étape, même tour, même rang d'entrée : ex aequo
      stageOut.push({ row, key: `${s}:${e.round}:${e.seed}` });
      eliminatedAt.set(e.fencerId, stageEliminatedAt(e.round));
    }
  });
  const last = stages[stages.length - 1];
  const entered = new Set(
    last.matches.flatMap(m => [m.fencerA?.id, m.fencerB?.id]).filter((id): id is string => !!id)
  );
  const front = ranking.filter(
    r => (entered.has(r.fencer.id) || laterIds.has(r.fencer.id)) && !out.has(r.fencer.id)
  );
  const frontIds = new Set(front.map(r => r.fencer.id));
  const rest = ranking.filter(r => !frontIds.has(r.fencer.id) && !out.has(r.fencer.id));
  // Restants : ordre reçu, rangs renumérotés depuis 1, égalités gardées (avant le tour suivant,
  // le classement reçu est encore celui d'avant le tableau)
  const result: PoolRanking[] = [];
  let frontPrev = NaN;
  let frontTie = 0;
  front.forEach((r, i) => {
    if (r.rank !== frontPrev) {
      frontTie = i;
      frontPrev = r.rank;
    }
    result.push({ ...r, rank: frontTie + 1 });
  });
  let tie = 0;
  stageOut.forEach(({ row, key }, i) => {
    if (i === 0 || stageOut[i - 1].key !== key) tie = i;
    result.push({ ...row, rank: front.length + tie + 1 });
  });
  // Autres : égalités du classement reçu gardées
  let prev = NaN;
  let tieStart = 0;
  rest.forEach((r, i) => {
    if (r.rank !== prev) {
      tieStart = i;
      prev = r.rank;
    }
    result.push({ ...r, rank: front.length + stageOut.length + tieStart + 1 });
  });
  return { ranking: result, eliminatedAt };
}

/**
 * Classement qui répartit le tour de poules suivant un tableau arrêté (Q5, ADR-0037) : les
 * restants dans l'ordre de leur rang d'entrée au tableau. `ranking` fournit les lignes (tour
 * qui précède le tableau) ; seuls les restants sont gardés, rang = rang d'entrée.
 */
export function rankingAfterStage(
  ranking: PoolRanking[],
  stage: TableauStageRecord
): PoolRanking[] {
  const out = new Set(stage.eliminated.map(e => e.fencerId));
  const seeds = entrySeeds(stage.matches);
  return ranking
    .filter(r => seeds.has(r.fencer.id) && !out.has(r.fencer.id))
    .map(r => ({ ...r, rank: seeds.get(r.fencer.id) as number }))
    .sort((a, b) => a.rank - b.rank);
}

/**
 * Tableau des résultats et de leurs exports (PDF du tableau, livret, XML) : le tableau en cours,
 * sinon le tableau arrêté clos (ADR-0037 : une étape close reste consultable)
 */
export const resultsTableauMatches = (
  current: TableauMatch[],
  closed: TableauStageRecord | undefined
): TableauMatch[] => (current.length === 0 && closed ? closed.matches : current);

/**
 * Tableau de l'export XML de l'écran (ADR-0076 décision 6, #1957) : celui des résultats
 * (`resultsTableauMatches`), sauf un tableau arrêté clos qui précède le dernier tour de poules
 * écrit (formule poules → tableau arrêté → poules) : il n'est pas écrit, comme par le moteur.
 * `lastPoolRound` : index du dernier tour de poules écrit (0 : premier tour)
 */
export function xmlTableauMatches(input: {
  current: TableauMatch[];
  stages: TableauStageRecord[];
  formula: FormulaV2 | undefined;
  lastPoolRound: number;
}): TableauMatch[] {
  const stage = input.stages[input.stages.length - 1];
  if (input.current.length > 0 || !stage) return input.current;
  const before = input.formula
    ? formulaSegment(input.formula, input.stages.length - 1)?.poolRounds
    : undefined;
  return before != null && before <= input.lastPoolRound ? [] : stage.matches;
}

/**
 * Tableaux arrêtés clos montrés à côté du tableau des résultats et de leurs exports (PDF,
 * livret ; ADR-0037 amendée le 2026-11-29 : un tableau préliminaire clos suivi d'un tableau reste
 * consultable) : tous quand un tableau est en cours ; sinon tous sauf le dernier, repris comme
 * tableau des résultats (`resultsTableauMatches`)
 */
export const closedTableauxBeside = (
  current: TableauMatch[],
  stages: TableauStageRecord[]
): TableauStageRecord[] => (current.length > 0 ? stages : stages.slice(0, -1));

/**
 * Classement qui répartit le tour de poules à tirer (écran et moteur, une seule fonction,
 * ADR-0042) : premier tour après un tableau arrêté clos : restants par rang d'entrée au
 * tableau (Q5, ADR-0037) ; sinon, réglage de répartition du tour à tirer (Q4, ADR-0036) : cumul
 * de tous les tours joués (`cumulative`, comme closePoolRound) ou classement de clôture du
 * dernier tour (défaut : tour seul, ou cumul si ce tour est classé par cumul, #2735).
 * `history` : tours joués (archivés), le dernier en dernier.
 */
export function seedRankingForNextRound(input: {
  formula: FormulaV2 | undefined;
  /** Tours joués (archivés) */
  history: Pool[][];
  stages: TableauStageRecord[];
  isLaserSabre: boolean;
}): PoolRanking[] {
  const played = input.history.length;
  const last = input.history[played - 1] ?? [];
  const lastRoundRanking = roundRanking(last, input.isLaserSabre);
  const stage = input.stages[input.stages.length - 1];
  // Premier tour après le dernier tableau arrêté clos (plusieurs tableaux arrêtés, ADR-0048)
  const firstAfterStage =
    !!stage &&
    !!input.formula &&
    formulaSegment(input.formula, input.stages.length - 1)?.poolRounds === played;
  if (firstAfterStage) return rankingAfterStage(lastRoundRanking, stage);
  // Réglage du tour à tirer (index = nombre de tours joués), comme nextRoundPlan
  const next = input.formula?.phases.some(p => p.kind === 'pool')
    ? phaseSettings(input.formula, { kind: 'pool', round: played })
    : undefined;
  return next?.seeding === 'cumulative'
    ? cumulativeRanking(input.history.slice(0, -1), last, input.isLaserSabre)
    : closingRanking({
        formula: input.formula,
        round: played - 1,
        pools: last,
        before: input.history.slice(0, -1),
        isLaserSabre: input.isLaserSabre,
      });
}
