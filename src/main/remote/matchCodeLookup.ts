/**
 * BPM - Escrime - Code court d'un match de tableau pour le serveur distant et les appareils de
 * piste (#2476). Règle du domaine appliquée à l'état de l'épreuve par le moteur
 * (engine/commands/matchCodes), en lecture seule. Codes de l'épreuve gardés une seconde : une
 * liste (kiosk) ne relit pas l'état à chaque match. undefined hors épreuve, hors tableau ou base
 * indisponible.
 * Licensed under GPL-3.0
 */
import type { DatabaseManager } from '../../database';
import type { CommandContext } from '../engine/commands/context';
import { tableauMatchCodes } from '../engine/commands/matchCodes';
import { sessionMatchId } from './scoreCommand';

const TTL_MS = 1000;
let cache: {
  db: DatabaseManager;
  competitionId: string;
  at: number;
  codes: Map<string, string>;
} | null = null;

export function matchCodeOf(
  db: DatabaseManager,
  competitionId: string | null | undefined,
  matchId: string,
  now: number = Date.now()
): string | undefined {
  if (!competitionId || competitionId === '__training__') return undefined;
  try {
    if (
      !cache ||
      cache.db !== db ||
      cache.competitionId !== competitionId ||
      now - cache.at >= TTL_MS
    ) {
      const comp = db.getCompetition(competitionId);
      if (!comp) return undefined;
      const state = (db.getSessionState(competitionId) ?? {}) as Record<string, unknown>;
      const ctx = { db } as unknown as CommandContext;
      cache = { db, competitionId, at: now, codes: tableauMatchCodes(ctx, comp, state) };
    }
    return cache.codes.get(sessionMatchId(competitionId, matchId));
  } catch {
    return undefined;
  }
}
