/**
 * BPM - Escrime - File d'une piste : match choisi sur la tablette, liste sans doublon (#2921)
 * Licensed under GPL-3.0
 */
import type { ArenaMatch } from '../../shared/types/remote';

/** Premier exemplaire de chaque match, ordre conservé */
export function uniqueById<T extends { id: string }>(matches: T[]): T[] {
  return matches.filter((m, i) => matches.findIndex(other => other.id === m.id) === i);
}

/**
 * Le match choisi quitte la file de la piste ; le match de tableau qu'il remplace, non terminé,
 * y revient en tête. Sans effet si le match choisi n'était pas en file.
 */
export function takeFromQueue(
  queues: Map<string, ArenaMatch[]>,
  arenaId: string,
  selectedId: string,
  replaced: ArenaMatch | null | undefined
): void {
  const queue = queues.get(arenaId);
  if (!queue?.some(m => m.id === selectedId)) return;
  const rest = queue.filter(m => m.id !== selectedId && m.id !== replaced?.id);
  const back =
    replaced && replaced.id !== selectedId && !replaced.poolId && replaced.status !== 'finished';
  queues.set(arenaId, back ? [replaced, ...rest] : rest);
}
