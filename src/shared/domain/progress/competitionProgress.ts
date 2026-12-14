/**
 * BPM - Escrime - Avancement d'une épreuve sur sa carte d'accueil (#2533, docs/adr/0062)
 * Règle pure : phase en cours (la première non terminée) et matchs saisis / total de cette phase.
 * Heure et hasard non utilisés ; l'état est fourni par l'appelant (moteur).
 * Licensed under GPL-3.0
 */
import {
  countRoundProgress,
  countTableauBouts,
  firstTableauRound,
  type TableauBoutLike,
} from '../tableau/tableauBouts';
import { isPoolMatchSettled } from '../pools/poolCompletion';

type PoolMatchLike = Parameters<typeof isPoolMatchSettled>[0];

export type ProgressPhaseKind =
  'not_started' | 'check_in' | 'pools' | 'tableau' | 'placement' | 'finished';

export interface ProgressPhase {
  kind: ProgressPhaseKind;
  /** Tour N des poules ; appel : tour N ≥ 2 seulement (appel d'un tour suivant) */
  round?: number;
  /** Taille du tableau (T32, T16…) : premier tour du tableau principal */
  tableauSize?: number;
}

export interface CompetitionProgress {
  phase: ProgressPhase;
  /** Matchs saisis / total de la phase en cours ; null si la phase n'a pas de matchs décomptés */
  matchesEntered: number | null;
  matchesTotal: number | null;
}

/** Entrée minimale tirée de l'état de l'épreuve (numéros de phase de sport.ts PHASE) */
export interface ProgressInput {
  currentPhase: number;
  currentPoolRound: number;
  /** Poules du tour courant */
  pools: Array<{ matches: PoolMatchLike[] }>;
  /** Poules de barrage des ex aequo (ouvertes ou closes) */
  barrages: Array<{ pool: { matches: PoolMatchLike[] } }>;
  /** Tableaux principaux : tableau unique, ou un par groupe (docs/adr/0024) */
  tableaux: TableauBoutLike[][];
  /** Tableaux de classement (consolante) : décomptés avec la phase tableau */
  consolations: TableauBoutLike[][];
  /** Épreuve par équipes : rencontres de poule et de tableau (réglées : statut « finished ») */
  teams?: { pool: Array<{ status: string }>; tableau: Array<{ status: string }> };
}

/** Numéros de phase de l'écran (PHASE, src/main/engine/commands/sport.ts) */
const PHASE = { checkin: 0, poolprep: 1, pools: 2, ranking: 3, quest: 4, tableau: 5, results: 6 };
/** Phases des équipes (docs/adr/0024) */
const TEAM_PHASE = { checkin: 10, teampool: 11, teamtableau: 12 };

interface Count {
  entered: number;
  total: number;
}

function countPools(pools: Array<{ matches: PoolMatchLike[] }>): Count {
  let entered = 0;
  let total = 0;
  for (const pool of pools) {
    // Poule sans matchs (état incomplet ou ancien) : rien à décompter
    for (const m of pool.matches ?? []) {
      total++;
      if (isPoolMatchSettled(m)) entered++;
    }
  }
  return { entered, total };
}

/** Matchs d'une liste de tableau, tour par tour (avancement de #2479, docs/adr/0062) */
function countBoutsOf(list: TableauBoutLike[]): Count {
  const rounds = new Set<number>();
  for (const m of list) if (m.round != null) rounds.add(m.round);
  let entered = 0;
  let total = 0;
  for (const round of rounds) {
    const c = countRoundProgress(list, round);
    entered += c.done;
    total += c.total;
  }
  // Matchs sans tour numéroté : décomptés comme avant (tableau sans tour)
  const unnumbered = countTableauBouts(list.filter(m => m.round == null));
  return { entered: entered + unnumbered.done, total: total + unnumbered.total };
}

function countBouts(lists: TableauBoutLike[][]): Count {
  let entered = 0;
  let total = 0;
  for (const list of lists) {
    const c = countBoutsOf(list);
    entered += c.entered;
    total += c.total;
  }
  return { entered, total };
}

const teamsUnsettled = (matches: Array<{ status: string }>): boolean =>
  matches.some(m => m.status !== 'finished');

const poolsUnsettled = (pools: Array<{ matches: PoolMatchLike[] }>): boolean => {
  const c = countPools(pools);
  return c.entered < c.total;
};

const tableauUnsettled = (lists: TableauBoutLike[][]): boolean => {
  const c = countBouts(lists);
  return c.entered < c.total;
};

/** Premier tour du tableau principal le plus grand : T32, T16… */
function tableauSizeOf(tableaux: TableauBoutLike[][]): number | undefined {
  let size: number | undefined;
  for (const list of tableaux) {
    const first = firstTableauRound(list);
    if (Number.isFinite(first) && (size === undefined || first > size)) size = first;
  }
  return size;
}

/**
 * Phase en cours : la première non terminée, dans l'ordre poules → barrages → tableau
 * (ADR-0062, question 1). Sans reste à jouer, la phase suit le numéro de phase de l'écran.
 */
export function phaseOfCompetition(input: ProgressInput): ProgressPhase {
  const { currentPhase, currentPoolRound, pools, barrages, tableaux, consolations, teams } = input;
  if (currentPhase === PHASE.results) return { kind: 'finished' };

  const round = currentPoolRound > 0 ? currentPoolRound : 1;
  if (poolsUnsettled(pools) || (teams && teamsUnsettled(teams.pool))) {
    return { kind: 'pools', round };
  }

  const barrageMatches = barrages.map(b => b.pool);
  if (poolsUnsettled(barrageMatches)) return { kind: 'placement' };

  const allTableaux = [...tableaux, ...consolations];
  const teamTableauOpen = !!teams && teamsUnsettled(teams.tableau);
  if ((tableaux.length > 0 && tableauUnsettled(allTableaux)) || teamTableauOpen) {
    return { kind: 'tableau', tableauSize: tableauSizeOf(tableaux) };
  }

  switch (currentPhase) {
    case PHASE.checkin:
    case PHASE.poolprep:
      // Appel d'un tour suivant : numéro du tour (ADR-0062, amendement du 2026-12-13)
      return currentPoolRound > 1
        ? { kind: 'check_in', round: currentPoolRound }
        : { kind: 'check_in' };
    case TEAM_PHASE.checkin:
      return { kind: 'check_in' };
    case PHASE.pools:
    case PHASE.quest:
    case TEAM_PHASE.teampool:
      return { kind: 'pools', round };
    case PHASE.ranking:
      return { kind: 'placement' };
    case PHASE.tableau:
    case TEAM_PHASE.teamtableau:
      return { kind: 'tableau', tableauSize: tableauSizeOf(tableaux) };
    default:
      // Écrans annexes (arbitres, journal…) : phase déduite des tables
      if (tableaux.length > 0) return { kind: 'tableau', tableauSize: tableauSizeOf(tableaux) };
      if (pools.length > 0) return { kind: 'pools', round };
      return { kind: 'check_in' };
  }
}

/** Matchs saisis / total de la phase en cours ; null si la phase ne compte pas de matchs */
export function phaseMatchCount(input: ProgressInput, phase: ProgressPhase): Count | null {
  let c: Count | null = null;
  const teamCount = (matches: Array<{ status: string }>): Count => ({
    entered: matches.filter(m => m.status === 'finished').length,
    total: matches.length,
  });
  if (phase.kind === 'pools') {
    const t = input.teams ? teamCount(input.teams.pool) : { entered: 0, total: 0 };
    const p = countPools(input.pools);
    c = { entered: p.entered + t.entered, total: p.total + t.total };
  } else if (phase.kind === 'placement') {
    c = countPools(input.barrages.map(b => b.pool));
  } else if (phase.kind === 'tableau') {
    const t = input.teams ? teamCount(input.teams.tableau) : { entered: 0, total: 0 };
    const b = countBouts([...input.tableaux, ...input.consolations]);
    c = { entered: b.entered + t.entered, total: b.total + t.total };
  }
  return c && c.total > 0 ? c : null;
}

/** Avancement complet d'une épreuve ; une épreuve jamais ouverte n'a pas d'état (null). */
export function competitionProgressOf(input: ProgressInput | null): CompetitionProgress {
  if (!input) return { phase: { kind: 'not_started' }, matchesEntered: null, matchesTotal: null };
  const phase = phaseOfCompetition(input);
  const count = phaseMatchCount(input, phase);
  return {
    phase,
    matchesEntered: count?.entered ?? null,
    matchesTotal: count?.total ?? null,
  };
}
