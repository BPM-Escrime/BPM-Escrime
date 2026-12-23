/**
 * BPM - Escrime - Préparation des poules : constantes et calculs purs (#2200)
 * Licensed under GPL-3.0
 */
import { Fencer, Pool, Match, MatchStatus } from '../../../shared/types';
import {
  separationQuota,
  SeparationCriterionKey,
} from '../../../shared/domain/pools/poolDistribution';
import {
  planPoolBouts,
  type PoolBoutOrderMode,
  type PoolBoutPlan,
} from '../../../shared/domain/pools/poolBoutOrder';
import type { PoolDistributionMode } from '../../../shared/domain/pools/poolDraw';
import type { PoolPrepDraft, PoolPrepViewProps, SeparationCriterion } from './types';

export const HINT_DISMISSED_KEY = 'bp_poolprep_hint_dismissed';
export const NAMES_SWAPPED_KEY = 'bp_poolprep_names_swapped';
export const RESTORE_WINDOW_MINUTES = 5;

/** Libellé d'un tireur : « Prénom N. » ou, inversé, « Nom Prénom » (présentation seule) */
export function formatFencerName(fencer: Fencer, swapped: boolean): string {
  return swapped
    ? `${fencer.lastName} ${fencer.firstName}`
    : `${fencer.firstName} ${fencer.lastName.charAt(0)}.`;
}

export const CRITERION_NOUN: Record<SeparationCriterionKey, string> = {
  byClub: 'pools.prep_crit_club',
  byRegion: 'pools.prep_crit_region',
  byNation: 'pools.prep_crit_nation',
};

export const CRITERION_LABEL: Record<SeparationCriterionKey, string> = {
  byClub: 'pools.prep_sep_club',
  byRegion: 'pools.prep_sep_region',
  byNation: 'pools.prep_sep_nation',
};

/** Arbitres gardés par numéro de poule quand les poules sont retirées (docs/adr/0053) */
export function keepRefereesByNumber(previous: Pool[], next: Pool[]): Pool[] {
  const byNumber = new Map(
    previous
      .filter(p => p.referees?.length)
      .map(p => [p.number, { referees: p.referees, refereeRoles: p.refereeRoles }] as const)
  );
  return next.map(p => {
    const kept = byNumber.get(p.number);
    return kept ? { ...p, ...kept } : p;
  });
}

export const POOL_ACCENTS = ['#3B5BDB', '#0D9488', '#7C3AED', '#D97706', '#DB2777', '#16A34A'];
export const POOL_ACCENT_BGS = [
  'rgba(59,91,219,0.10)',
  'rgba(13,148,136,0.10)',
  'rgba(124,58,237,0.10)',
  'rgba(217,119,6,0.10)',
  'rgba(219,39,119,0.10)',
  'rgba(22,163,74,0.10)',
];

export const isSeparationKey = (k: SeparationCriterion['key']): k is SeparationCriterionKey =>
  k in CRITERION_NOUN;

export const getActiveCriteria = (criteria: SeparationCriterion[]): SeparationCriterionKey[] =>
  criteria.filter(c => c.enabled).flatMap(c => (isSeparationKey(c.key) ? [c.key] : []));

export const formatElapsedTime = (seconds: number): string => {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${minutes}m ${secs}s`;
};

/** « Club Street Fighter » → « Street Fighter » (gain de place, nom complet en infobulle) */
export const shortClub = (club: string) => club.replace(/^club\s+/i, '');

export const formatConflicts = (conflicts: Map<string, number>) =>
  [...conflicts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([v, n]) => `${n}× ${v}`)
    .join(', ');

const countBy = (list: Fencer[], pick: (f: Fencer) => string | undefined) => {
  const counts = new Map<string, number>();
  list.forEach(f => {
    const v = pick(f)?.trim();
    if (v) counts.set(v, (counts.get(v) || 0) + 1);
  });
  return counts;
};

/**
 * Valeurs au-delà du quota dans une poule (club, région…) → nombre d'occurrences.
 * Quota BPM - Escrime : ⌈effectif de la valeur / nb poules⌉ (un gros club se répartit sans alerte).
 */
export const getPoolConflicts = (
  pools: Pool[],
  pool: Pool,
  pick: (f: Fencer) => string | undefined
): Map<string, number> => {
  const allPoolFencers = pools.flatMap(p => p.fencers);
  const counts = countBy(pool.fencers, pick);
  const totals = countBy(allPoolFencers, pick);
  counts.forEach((n, v) => {
    if (n <= separationQuota(totals.get(v) ?? n, pools.length)) counts.delete(v);
  });
  return counts;
};

export const isCriterionEnabled = (criteria: SeparationCriterion[], key: SeparationCriterionKey) =>
  criteria.some(c => c.key === key && c.enabled);

/** Critère de séparation de priorité 1 (premier actif) : valeur affichée dans la pastille (#1440) */
export const primaryKeyOf = (criteria: SeparationCriterion[]) =>
  criteria.find(
    (c): c is SeparationCriterion & { key: SeparationCriterionKey } =>
      c.enabled && c.key in CRITERION_NOUN
  )?.key;

export const primaryValueOf = (
  primaryKey: SeparationCriterionKey | undefined,
  f: Fencer
): string | undefined => {
  if (primaryKey === 'byRegion') return f.region;
  if (primaryKey === 'byNation') return f.nationality;
  return f.club;
};

/** Classement moyen des tireurs classés de la poule (force de la poule) */
export const getPoolAvgRanking = (pool: Pool): number | null => {
  const ranks = pool.fencers.map(f => f.ranking).filter((r): r is number => r != null && r > 0);
  return ranks.length ? Math.round(ranks.reduce((a, b) => a + b, 0) / ranks.length) : null;
};

/** Critères de séparation à l'ouverture, ordre et activation repris du brouillon (#1649) */
export function initialCriteria(o: {
  customDistribution: PoolPrepViewProps['customDistribution'];
  levelRankOf: PoolPrepViewProps['levelRankOf'];
  distribution: PoolDistributionMode | undefined;
  separationKeys: PoolPrepViewProps['separationKeys'];
  initialDraft: PoolPrepDraft | null;
}): SeparationCriterion[] {
  const { customDistribution, levelRankOf, distribution, separationKeys, initialDraft } = o;
  // Poules de niveau par rang (docs/adr/0081)
  const byRank = distribution === 'byRank';
  const defaults: SeparationCriterion[] = [
    // Classement : rang 1 par défaut (serpentin puis échanges entre rangs voisins, o.68.2),
    // toujours actif, déplaçable ; l'ordre des critères fixe leur priorité
    { key: 'byRanking' as const, label: 'Classement', enabled: true },
    { key: 'byClub' as const, label: 'Club', enabled: !customDistribution && !byRank },
    { key: 'byRegion' as const, label: 'Région', enabled: !customDistribution && !byRank },
    { key: 'byNation' as const, label: 'Nation', enabled: false },
    ...(levelRankOf
      ? [{ key: 'byLevel' as const, label: 'Niveau', enabled: distribution === 'byLevel' }]
      : []),
  ].filter(c => !separationKeys || separationKeys.includes(c.key));
  if (!initialDraft) return defaults;
  // Ordre et activation repris du brouillon (#1649)
  const restored = initialDraft.criteria.flatMap(d => {
    const c = defaults.find(x => x.key === d.key);
    return c ? [{ ...c, enabled: c.key === 'byRanking' || (d.enabled && !byRank) }] : [];
  });
  return [...restored, ...defaults.filter(c => !restored.some(r => r.key === c.key))];
}

export interface MatchPlanOptions {
  customMatchOrder: PoolPrepViewProps['customMatchOrder'];
  boutOrderMode: PoolBoutOrderMode;
}

/**
 * Numéros et ordre des matchs (#1964) : coéquipiers sur les numéros réservés (o.70),
 * sauf échange manuel (keepPositions) où seule la table est choisie.
 */
const planFor = (
  { customMatchOrder, boutOrderMode }: MatchPlanOptions,
  poolFencers: Fencer[],
  criteria: SeparationCriterionKey[],
  keepPositions: boolean
): Pick<PoolBoutPlan, 'positions' | 'bouts'> =>
  customMatchOrder
    ? { positions: poolFencers, bouts: customMatchOrder(poolFencers) }
    : planPoolBouts(poolFencers, criteria, { mode: boutOrderMode, keepPositions });

export function regeneratePoolMatches(
  options: MatchPlanOptions,
  pool: Pool,
  criteria: SeparationCriterionKey[],
  maxScore: number,
  keepPositions = false
): Pool {
  const { positions, bouts: matchOrder } = planFor(options, pool.fencers, criteria, keepPositions);
  pool = { ...pool, fencers: positions };
  const now = new Date();

  const newMatches: Match[] = matchOrder.map(([a, b], matchIndex) => ({
    id: crypto.randomUUID(),
    number: matchIndex + 1,
    fencerA: pool.fencers[a - 1],
    fencerB: pool.fencers[b - 1],
    scoreA: null,
    scoreB: null,
    maxScore,
    status: MatchStatus.NOT_STARTED,
    poolId: pool.id,
    createdAt: now,
    updatedAt: now,
  }));

  return {
    ...pool,
    matches: newMatches,
    isComplete: false,
    ranking: [],
    updatedAt: now,
  };
}
