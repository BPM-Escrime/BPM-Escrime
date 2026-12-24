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

/** Événements dans l'ordre des révisions ; un score effacé n'a plus d'auteur */
export function lastScoreAuthors(events: readonly ScoreEvent[]): Record<string, ScoreAuthor> {
  const out: Record<string, ScoreAuthor> = {};
  for (const e of events) {
    const matchId = (e.payload as { matchId?: unknown }).matchId;
    if (typeof matchId !== 'string') continue;
    if (e.type === 'ScoreRecorded') out[matchId] = { source: e.source, author: e.author };
    else if (e.type === 'ScoreCleared') delete out[matchId];
  }
  return out;
}
