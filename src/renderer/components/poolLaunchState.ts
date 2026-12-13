/**
 * BPM - Escrime - État « poules lancées » (#1499)
 * Licensed under GPL-3.0
 */

import { MatchStatus, Pool } from '../../shared/types';
import type { Phase } from '../hooks/useCompetitionSession';
import type { PoolPreparation } from '../../shared/api/events';

/** Au moins un match de poule saisi (score ou statut avancé) : le relancer perdrait les scores */
export const poolsHaveScores = (pools: Pool[]): boolean =>
  pools.some(p =>
    (p.matches ?? []).some(
      m => m.status !== MatchStatus.NOT_STARTED || m.scoreA != null || m.scoreB != null
    )
  );

const isScored = (m: Pool['matches'][number]): boolean =>
  m.status !== MatchStatus.NOT_STARTED || m.scoreA != null || m.scoreB != null;

/**
 * Composition des poules (tireurs, ordre, matchs, arbitres prévus) : sert à détecter une
 * modification en préparation (#1992, arbitres : docs/adr/0053)
 */
export const poolsLayoutKey = (pools: Pool[]): string =>
  pools
    .map(
      p =>
        `${p.fencers.map(f => f.id).join(',')}|${(p.matches ?? []).map(m => m.id).join(',')}|${(p.referees ?? []).map(r => r.id).join(',')}`
    )
    .join('/');

/** Des matchs déjà saisis disparaîtraient en remplaçant `current` par `next` (#1992) */
export const scoredMatchesLost = (current: Pool[], next: Pool[]): boolean => {
  const kept = new Set(next.flatMap(p => (p.matches ?? []).map(m => m.id)));
  return current.some(p => (p.matches ?? []).some(m => isScored(m) && !kept.has(m.id)));
};

/** Les poules contiennent exactement ces tireurs (appel inchangé depuis la préparation, #1992) */
export const poolsMatchFencers = (pools: Pool[], fencers: { id: string }[]): boolean => {
  if (pools.length === 0) return false;
  const placed = new Set(pools.flatMap(p => p.fencers.map(f => f.id)));
  return placed.size === fencers.length && fencers.every(f => placed.has(f.id));
};

const POST_LAUNCH_PHASES: Phase[] = ['pools', 'ranking', 'quest', 'tableau', 'results'];

/** Session sans drapeau persisté (ancienne version) : déduit si les poules ont déjà été lancées */
export const inferPoolsLaunched = (
  phase: Phase | undefined,
  pools: Pool[] | undefined,
  poolHistory: Pool[][] | undefined
): boolean =>
  (phase !== undefined && POST_LAUNCH_PHASES.includes(phase)) ||
  (poolHistory?.length ?? 0) > 0 ||
  poolsHaveScores(pools ?? []);

/**
 * Tour courant ouvert à l'écran : poules lancées, ou poules présentes (préparées). Sinon le tour
 * n'est pas tiré (appel d'un tour suivant, après closePoolRound) : il ne se montre pas comme joué.
 */
export const poolRoundOpen = (s: { pools: readonly unknown[]; poolsLaunched: boolean }): boolean =>
  s.poolsLaunched || s.pools.length > 0;

/** Dernier tour tiré, affiché par l'onglet Poules : le tour courant s'il est ouvert, sinon le précédent */
export const shownPoolRound = (
  currentPoolRound: number,
  s: { pools: readonly unknown[]; poolsLaunched: boolean }
): number => (poolRoundOpen(s) ? currentPoolRound : Math.max(1, currentPoolRound - 1));

/**
 * Poules en base d'une version précédente (`preparedPools` de getCompetitionState, lecture
 * seule) : elles ne valent que pour le tour où elles ont été tirées, le premier, avant toute
 * clôture. Un tour suivant non tiré (tour 2, poolHistory non vide) ne les reprend pas : ce
 * seraient les poules et les scores du tour 1.
 */
export const preparedPoolsToRestore = <P>(
  state: { currentPoolRound?: number; poolHistory?: readonly unknown[] } | null | undefined,
  preparedPools: P[]
): P[] =>
  (state?.currentPoolRound ?? 1) <= 1 && (state?.poolHistory?.length ?? 0) === 0
    ? preparedPools
    : [];

/**
 * Verrouillage des onglets : Préparation tant que les poules ne sont pas préparées,
 * Poules tant qu'elles n'ont pas été lancées (libres ensuite)
 */
export const poolTabLock = (s: {
  pools: Pool[];
  poolHistory: Pool[][];
  skipPoolPhase: boolean;
  poolsLaunched: boolean;
}): { prepLocked: boolean; poolsLocked: boolean } => ({
  prepLocked: s.pools.length === 0 && s.poolHistory.length === 0 && !s.skipPoolPhase,
  poolsLocked: !s.poolsLaunched && s.poolHistory.length === 0,
});

/**
 * Préparation figée (docs/adr/0066) : poules lancées, ni « Repréparer » ni retour par l'appel en
 * cours. Piste et arbitres restent modifiables tant qu'aucun tableau n'est généré.
 */
export const poolPrepFreeze = (s: {
  poolsLaunched: boolean;
  relaunchPending: boolean;
  reprepare: boolean;
  pools: Pool[];
  tableauMatchCount: number;
}): { frozen: boolean; editable: boolean } => ({
  frozen: s.poolsLaunched && !s.relaunchPending && !s.reprepare && s.pools.length > 0,
  editable: s.tableauMatchCount === 0,
});

/**
 * Matchs de tableau existants, tous tableaux confondus : tableau affiché, consolantes et
 * tableaux des groupes séparés (ADR-0024). Un seul suffit à figer la préparation (ADR-0066 §2).
 */
export const tableauMatchCountOf = (
  tableauMatches: readonly unknown[],
  consolationBrackets: readonly { matches: readonly unknown[] }[],
  groupTableaux: Record<string, { tableauMatches: readonly unknown[] } | undefined> | undefined
): number =>
  tableauMatches.length +
  consolationBrackets.reduce((n, b) => n + b.matches.length, 0) +
  Object.values(groupTableaux ?? {}).reduce((n, g) => n + (g?.tableauMatches.length ?? 0), 0);

/** Brouillon de la vue figée ou repréparée : poules lancées et critères enregistrés (ADR-0066) */
export const launchedPrepDraftOf = (
  pools: Pool[],
  preparation: PoolPreparation | undefined
): { pools: Pool[]; poolCount: number; criteria: PoolPreparation['separation'] } => ({
  pools,
  poolCount: pools.length,
  // Réglages inconnus (poules lancées avant l'ADR-0066) : critères par défaut de la vue
  criteria: preparation?.separation ?? [],
});

/** Réglages envoyés au lancement avec la composition (docs/adr/0066) */
export const poolPreparationOf = (s: {
  poolCount: number;
  minPerPool: number;
  maxPerPool: number;
  criteria: PoolPreparation['separation'];
}): PoolPreparation => ({
  poolCount: s.poolCount,
  minPerPool: s.minPerPool,
  maxPerPool: s.maxPerPool,
  separation: s.criteria.map(c => ({ key: c.key, enabled: c.enabled })),
});

/**
 * « Repréparer » (docs/adr/0066 § 3) : confirmation, ou l'alerte de perte des scores s'il y en a ;
 * puis vue rééditable, tailles reprises des réglages lancés. Rien n'est écrit.
 */
export async function startReprepare(d: {
  pools: Pool[];
  preparation: PoolPreparation | undefined;
  confirmScoresLoss: () => Promise<boolean>;
  confirmReprepare: () => Promise<boolean>;
  setSizes: (min: number, max: number) => void;
  open: () => void;
}): Promise<boolean> {
  const ok = poolsHaveScores(d.pools) ? await d.confirmScoresLoss() : await d.confirmReprepare();
  if (!ok) return false;
  if (d.preparation) d.setSizes(d.preparation.minPerPool, d.preparation.maxPerPool);
  d.open();
  return true;
}
