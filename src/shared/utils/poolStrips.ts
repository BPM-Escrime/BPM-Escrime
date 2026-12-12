/**
 * BPM - Escrime - Attribution des pistes aux poules
 * Même règle que le serveur de saisie distante : pool.strip si défini,
 * sinon première piste libre dans l'ordre des poules.
 * Licensed under GPL-3.0
 */

export interface PoolStripInput {
  id: string;
  number: number;
  strip?: number | null;
  /** Poule dédoublée (docs/adr/0072) : toutes ses pistes sont prises */
  strips?: number[];
}

export function computePoolStrips(
  pools: PoolStripInput[],
  arenaCount: number,
  stripStart = 1,
  unavailable: readonly number[] = []
): Map<string, number> {
  const result = new Map<string, number>();
  const used = new Set<number>();
  const sorted = [...pools].sort((a, b) => a.number - b.number);
  for (const p of sorted) {
    const s = Number(p.strip);
    if (Number.isInteger(s) && s >= stripStart && s <= arenaCount) {
      result.set(p.id, s);
      used.add(s);
    }
    for (const other of p.strips ?? []) used.add(other);
  }
  let next = stripStart;
  unavailable.forEach(n => used.add(n));
  for (const p of sorted) {
    if (result.has(p.id)) continue;
    while (used.has(next)) next++;
    if (next > arenaCount) break;
    result.set(p.id, next);
    used.add(next);
  }
  return result;
}
