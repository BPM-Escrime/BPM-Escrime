/**
 * BPM - Escrime - Critères de séparation du tirage des poules, du contrat (generatePools, MCP)
 * au tirage du domaine (sorti de sport.ts).
 * Licensed under GPL-3.0
 */
import {
  separationOfDistribution,
  type PoolSeparation,
} from '../../../shared/domain/pools/poolDraw';
import type { PoolPreparation } from '../../../shared/api/events';
import type { CompetitionSettings } from '../../../shared/types';
import { poolDistributionOfRound } from '../../../shared/domain/formula/formulaV2';

const SEPARATION_KEYS = ['byRanking', 'byClub', 'byRegion', 'byNation'] as const;

/** Critères ordonnés (contrat, MCP) → séparation du tirage ; classement toujours actif, en tête par défaut */
export function separationFromKeys(
  raw: Array<(typeof SEPARATION_KEYS)[number]> | undefined
): PoolSeparation[] | undefined {
  if (raw === undefined) return undefined;
  const keys = [...new Set(raw)];
  const ordered = keys.includes('byRanking') ? keys : (['byRanking', ...keys] as typeof keys);
  return [
    ...ordered.map(key => ({ key, enabled: true })),
    ...SEPARATION_KEYS.filter(k => !ordered.includes(k)).map(key => ({ key, enabled: false })),
  ];
}

/**
 * Réglages enregistrés avec les poules lancées (docs/adr/0066) : ceux de l'écran avec sa
 * composition (absents : inconnus), sinon ceux du tirage du moteur
 */
export function launchPreparation(
  options: {
    composition?: unknown;
    preparation?: PoolPreparation;
    separation?: PoolSeparation[];
  },
  settings: CompetitionSettings | undefined,
  round: number,
  drawn: { min: number; max: number; pools: unknown[] }
): PoolPreparation | undefined {
  if (options.composition) return options.preparation;
  // Répartition du tour (formule) : « par niveau » ajoute le critère Niveau (docs/adr/0043)
  const distribution = poolDistributionOfRound(settings, round);
  return {
    poolCount: drawn.pools.length,
    minPerPool: drawn.min,
    maxPerPool: drawn.max,
    separation: separationOfDistribution(distribution, options.separation).map(c => ({
      key: c.key,
      enabled: c.enabled,
    })),
  };
}

/**
 * Bornes de taille de l'état (`poolPrepParams`) : celles du tirage ; avec la composition de
 * l'écran, celles déjà gardées, puis celles de la préparation enregistrée (docs/adr/0066)
 */
export function poolPrepParamsOf(
  session: Record<string, unknown>,
  options: { composition?: unknown },
  preparation: PoolPreparation | undefined,
  drawn: { min: number; max: number; pools: unknown[] }
): { minFencersPerPool: number; maxFencersPerPool: number; poolCount: number } {
  return {
    minFencersPerPool: drawn.min,
    maxFencersPerPool: drawn.max,
    ...(options.composition ? (session.poolPrepParams as Record<string, number> | undefined) : {}),
    ...(preparation
      ? { minFencersPerPool: preparation.minPerPool, maxFencersPerPool: preparation.maxPerPool }
      : {}),
    poolCount: drawn.pools.length,
  };
}
