/**
 * BPM - Escrime - Avancement public d'une épreuve (portail de la journée, #2499)
 * Licensed under GPL-3.0
 */
export type PublicStage = 'waiting' | 'pools' | 'tableau' | 'finished';

export function publicStage(input: {
  pools: number;
  tableau: ReadonlyArray<{ finished?: boolean }>;
  results: number;
}): PublicStage {
  const { pools, tableau, results } = input;
  if (results > 0 && tableau.every(m => m.finished)) return 'finished';
  if (tableau.length > 0) return 'tableau';
  return pools > 0 ? 'pools' : 'waiting';
}
