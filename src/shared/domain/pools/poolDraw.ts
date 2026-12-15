/**
 * BPM - Escrime - Tirage des poules : fonction unique (#1979, lot 4)
 * Écran (PoolPrepView) et moteur (MCP, generate_pools) tirent par cette fonction. Avant le
 * lot 4, l'écran avait son propre tirage (critères ordonnés, nation, niveau) et le moteur
 * un tirage figé (club + région après le classement).
 * Licensed under GPL-3.0
 */
import { MatchStatus, type Fencer, type Match, type Pool } from '../../types';
import {
  distributeFencersByRank,
  distributeFencersGroupedByLevel,
  distributeFencersToPoolsSerpentine,
  type SeparationCriterionKey,
} from './poolDistribution';
import { planPoolBouts, type PoolBoutOrderMode } from './poolBoutOrder';
import { levelRankOf as fencerLevelRank } from '../fencers/teamEntry';

/** Critère de séparation, dans l'ordre de priorité ; « byRanking » = position du serpentin */
export type PoolSeparationKey = SeparationCriterionKey | 'byLevel' | 'byRanking';
export interface PoolSeparation {
  key: PoolSeparationKey;
  enabled: boolean;
}

/**
 * Défaut (BPM - Escrime) : serpentin sur le classement, puis club et région résolus par
 * échanges entre rangs voisins (o.68.2) ; nation inactive.
 */
export const DEFAULT_POOL_SEPARATION: readonly PoolSeparation[] = [
  { key: 'byRanking', enabled: true },
  { key: 'byClub', enabled: true },
  { key: 'byRegion', enabled: true },
  { key: 'byNation', enabled: false },
];

export type PoolDistributionMode = 'serpentine' | 'byLevel' | 'byRank';

/**
 * Critères du tirage pour la répartition de la formule (écran et moteur) : « par niveau » active
 * « Niveau » ; « par rang » garde le classement seul, club, région et nation inactifs (docs/adr/0081)
 */
export function separationOfDistribution(
  distribution: PoolDistributionMode | undefined,
  base: readonly PoolSeparation[] = DEFAULT_POOL_SEPARATION
): PoolSeparation[] {
  if (distribution === 'byRank') return rankOnlySeparation(base);
  const rest = base.filter(c => c.key !== 'byLevel');
  return distribution === 'byLevel' ? [...rest, { key: 'byLevel', enabled: true }] : [...base];
}

/** Classement seul actif, en tête ; les autres critères gardés inactifs (docs/adr/0081) */
function rankOnlySeparation(base: readonly PoolSeparation[]): PoolSeparation[] {
  const others = [...base, ...DEFAULT_POOL_SEPARATION].filter(
    (c, i, all) =>
      c.key !== 'byRanking' && c.key !== 'byLevel' && all.findIndex(x => x.key === c.key) === i
  );
  return [
    { key: 'byRanking', enabled: true },
    ...others.map(c => ({ key: c.key, enabled: false })),
  ];
}

const SEPARATION_KEYS: ReadonlySet<string> = new Set(['byClub', 'byRegion', 'byNation']);
const isSeparationKey = (k: PoolSeparationKey): k is SeparationCriterionKey =>
  SEPARATION_KEYS.has(k);

/** Critères de séparation actifs (hors classement et niveau), dans l'ordre */
export function activeSeparation(criteria: readonly PoolSeparation[]): SeparationCriterionKey[] {
  return criteria.filter(c => c.enabled).flatMap(c => (isSeparationKey(c.key) ? [c.key] : []));
}

/** Critères actifs placés avant / après le classement */
export function splitSeparation(criteria: readonly PoolSeparation[]): {
  above: SeparationCriterionKey[];
  below: SeparationCriterionKey[];
} {
  const r = criteria.findIndex(c => c.key === 'byRanking');
  if (r < 0) return { above: activeSeparation(criteria), below: [] };
  return {
    above: activeSeparation(criteria.slice(0, r)),
    below: activeSeparation(criteria.slice(r + 1)),
  };
}

export interface DrawPoolsOptions {
  poolCount: number;
  poolMaxScore: number;
  /** Critères ordonnés ; défaut DEFAULT_POOL_SEPARATION */
  separation?: readonly PoolSeparation[];
  /** Répartition de la formule : « byRank », poules de niveau par rang (docs/adr/0081) */
  distribution?: PoolDistributionMode;
  /** Rang de niveau (« byLevel » actif) ; défaut : niveau du tireur, du plus faible au plus fort */
  levelRankOf?: (fencer: Fencer) => number;
  /** Répartition imposée (mode spécial) */
  customDistribution?: (fencers: Fencer[], poolCount: number) => Fencer[][];
  /** Ordre des matchs imposé (mode spécial) */
  customMatchOrder?: (poolFencers: Fencer[]) => [number, number][];
  /** Ordre des matchs : règlement FIE (défaut) ou rondes (#1964) */
  boutOrder?: PoolBoutOrderMode;
  /** Tour de poules (> 1 : identifiant de phase du tour) */
  round?: number;
  /** Identifiants, heure et tirage des positions injectés (domaine pur) */
  newId: () => string;
  now: () => Date;
  random: () => number;
}

/** Répartition des tireurs dans les poules, selon les critères */
export function distributePools(
  fencers: Fencer[],
  options: Pick<
    DrawPoolsOptions,
    'poolCount' | 'separation' | 'distribution' | 'levelRankOf' | 'customDistribution' | 'random'
  >
): Fencer[][] {
  const separation = options.separation ?? DEFAULT_POOL_SEPARATION;
  const { poolCount } = options;
  const levelRankOf = options.levelRankOf ?? fencerLevelRank;
  if (options.customDistribution) return options.customDistribution(fencers, poolCount);
  // Poules de niveau par rang (docs/adr/0081) : blocs de rangs consécutifs, sans séparation
  if (options.distribution === 'byRank') return distributeFencersByRank(fencers, poolCount);
  if (separation.some(c => c.key === 'byLevel' && c.enabled)) {
    return distributeFencersGroupedByLevel(
      fencers,
      poolCount,
      levelRankOf,
      activeSeparation(separation).includes('byClub')
    );
  }
  const { above, below } = splitSeparation(separation);
  return distributeFencersToPoolsSerpentine(fencers, poolCount, above, below, options.random);
}

/** Numéros et ordre des matchs d'une poule (#1964) */
export function planPoolMatches(
  poolFencers: Fencer[],
  options: Pick<DrawPoolsOptions, 'separation' | 'customMatchOrder' | 'boutOrder'> & {
    keepPositions?: boolean;
  }
): { positions: Fencer[]; bouts: [number, number][] } {
  if (options.customMatchOrder) {
    return { positions: poolFencers, bouts: options.customMatchOrder(poolFencers) };
  }
  return planPoolBouts(
    poolFencers,
    activeSeparation(options.separation ?? DEFAULT_POOL_SEPARATION),
    {
      mode: options.boutOrder,
      keepPositions: options.keepPositions,
    }
  );
}

/** Poule complète (tireurs placés, matchs à tirer) à partir d'une répartition */
export function buildPool(
  drawn: Fencer[],
  index: number,
  options: DrawPoolsOptions & { keepPositions?: boolean }
): Pool {
  const now = options.now();
  const poolId = options.newId();
  const plan = planPoolMatches(drawn, options);
  const poolFencers = plan.positions;
  const matches: Match[] = plan.bouts.map(([a, b], matchIndex) => ({
    id: options.newId(),
    poolId,
    number: matchIndex + 1,
    fencerA: poolFencers[a - 1],
    fencerB: poolFencers[b - 1],
    scoreA: null,
    scoreB: null,
    maxScore: options.poolMaxScore,
    status: MatchStatus.NOT_STARTED,
    createdAt: now,
    updatedAt: now,
  }));
  const round = options.round ?? 1;
  return {
    id: poolId,
    number: index + 1,
    phaseId: round > 1 ? `phase-pools-r${round}` : 'phase-pools',
    fencers: poolFencers,
    matches,
    referees: [],
    isComplete: false,
    hasError: false,
    ranking: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Tirage des poules : répartition puis numéros et ordre des matchs */
export function drawPools(fencers: Fencer[], options: DrawPoolsOptions): Pool[] {
  if (fencers.length === 0 || options.poolCount <= 0) return [];
  return distributePools(fencers, options).map((drawn, index) => buildPool(drawn, index, options));
}
