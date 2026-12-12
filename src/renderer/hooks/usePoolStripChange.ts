/**
 * BPM - Escrime - Changement de piste d'une poule (#1037, #1501)
 * Appliqué immédiatement (saisie distante, liens, QR) ; écrit par le moteur (assignMatches).
 * « local » : moteur absent (hors Electron), état de l'écran seul.
 * Licensed under GPL-3.0
 */
import type { Dispatch, SetStateAction } from 'react';
import type { Pool } from '../../shared/types';
import type { AssignmentsInput } from './usePoolsLaunch';
import { consecutiveStrips, isSplitPool, restripPool } from '../../shared/domain/pools/splitPool';

export function usePoolStripChange<P extends Pool>(
  pools: P[],
  setPools: Dispatch<SetStateAction<P[]>>,
  /** Piste écrite par le moteur (assignMatches, docs/adr/0017) ; absent : écran seul */
  assign?: (input: AssignmentsInput) => Promise<'recorded' | 'local' | 'refused'>
) {
  return async (poolId: string, strip: number | undefined) => {
    const target = pools.find(p => p.id === poolId);
    if (!target) return;
    // Poule dédoublée (docs/adr/0072 §4) : même nombre de pistes, consécutives à partir de la
    // piste choisie ; pas de retrait (le nombre change par « Repréparer »)
    if (isSplitPool(target)) {
      if (strip === undefined) return;
      const strips = consecutiveStrips(strip, target.strips!.length);
      const done = assign ? await assign({ pools: [{ poolId, strips }] }) : 'local';
      if (done !== 'local') return;
      const moved = restripPool(target, strips);
      setPools(prev => prev.map(p => (p.id === poolId ? moved : p)));
      return;
    }
    const outcome = assign ? await assign({ pools: [{ poolId, strip: strip ?? null }] }) : 'local';
    if (outcome !== 'local') return;
    const updated = { ...target, strip };
    setPools(prev => prev.map(p => (p.id === poolId ? updated : p)));
  };
}
