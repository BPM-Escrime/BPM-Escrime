/**
 * BPM - Escrime - Auteur de la dernière saisie du score de chaque match (#2477, docs/adr/0108),
 * lu du journal. Pur.
 * Licensed under GPL-3.0
 */
import type { EventSource } from '../../api/events';

export interface ScoreAuthor {
  source: EventSource;
  author: string | null;
}

interface ScoreEvent {
  type: string;
  payload: unknown;
  source: EventSource;
  author: string | null;
}

/** Événements lus par lastScoreAuthors */
export const SCORE_AUTHOR_EVENTS = [
  'ScoreRecorded',
  'ScoreCleared',
  'PoolsGenerated',
  'TableauCleared',
  'TableauStageClosed',
  'TableauGenerated',
] as const;

/**
 * Événements dans l'ordre des révisions ; un score effacé n'a plus d'auteur. Les matchs de
 * tableau reprennent les mêmes identifiants d'un tableau à l'autre : tout tableau effacé, clos
 * ou regénéré les oublie.
 */
export function lastScoreAuthors(events: readonly ScoreEvent[]): Record<string, ScoreAuthor> {
  const out = new Map<string, ScoreAuthor & { poolId: string | null }>();
  const forget = (gone: (poolId: string | null) => boolean) => {
    for (const [matchId, a] of out) if (gone(a.poolId)) out.delete(matchId);
  };
  const tableau = () => forget(poolId => poolId === null);
  for (const e of events) {
    const p = e.payload as {
      matchId?: string;
      poolId?: string;
      barrageId?: string;
      correction?: { rebuildTableau?: boolean };
      pools?: { poolId: string }[];
    };
    if (e.type === 'ScoreRecorded' && p.matchId) {
      if (p.correction?.rebuildTableau) tableau();
      out.set(p.matchId, {
        source: e.source,
        author: e.author,
        poolId: p.poolId ?? p.barrageId ?? null,
      });
    } else if (e.type === 'ScoreCleared' && p.matchId) out.delete(p.matchId);
    else if (e.type === 'PoolsGenerated') {
      const redrawn = new Set(p.pools?.map(pool => pool.poolId));
      forget(poolId => poolId !== null && redrawn.has(poolId));
    } else if (e.type !== 'ScoreRecorded') tableau();
  }
  return Object.fromEntries(
    [...out].map(([matchId, { source, author }]) => [matchId, { source, author }])
  );
}
