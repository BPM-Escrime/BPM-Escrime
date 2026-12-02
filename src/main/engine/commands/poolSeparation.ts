/**
 * BPM - Escrime - Critères de séparation du tirage des poules, du contrat (generatePools, MCP)
 * au tirage du domaine (sorti de sport.ts).
 * Licensed under GPL-3.0
 */
import type { PoolSeparation } from '../../../shared/domain/pools/poolDraw';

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
