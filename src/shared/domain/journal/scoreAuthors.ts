/**
 * BPM - Escrime - Auteur de la dernière saisie du score de chaque match (#2477, docs/adr/0109),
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
  'FencerReinstated',
] as const;

interface Entry extends ScoreAuthor {
  /** null : match de tableau */
  poolId: string | null;
  /** Tireur sanctionné par le statut spécial de la saisie */
  sanctioned: string | null;
}

/**
 * Événements dans l'ordre des révisions ; un score effacé n'a plus d'auteur. Les matchs de
 * tableau reprennent les mêmes identifiants d'un tableau à l'autre : un tableau effacé, clos ou
 * regénéré les oublie (tableau d'un groupe : ses seuls matchs, préfixés « groupe: », comme
 * projectCompetition). Un tirage de poules retire les tours suivants et les tableaux.
 */
export function lastScoreAuthors(events: readonly ScoreEvent[]): Record<string, ScoreAuthor> {
  const out = new Map<string, Entry>();
  const poolRounds = new Map<string, number>();
  const groups = new Set<string>();
  const forget = (gone: (e: Entry, matchId: string) => boolean) => {
    for (const [matchId, e] of out) if (gone(e, matchId)) out.delete(matchId);
  };
  const tableaux = () => forget(e => e.poolId === null);
  const tableau = (group?: string) =>
    forget(
      (e, id) =>
        e.poolId === null &&
        (group ? id.startsWith(`${group}:`) : ![...groups].some(g => id.startsWith(`${g}:`)))
    );
  for (const e of events) {
    const p = e.payload as {
      matchId?: string;
      poolId?: string;
      barrageId?: string;
      specialStatus?: string;
      fencerId?: string | null;
      correction?: { rebuildTableau?: boolean };
      round?: number;
      pools?: { poolId: string }[];
      group?: string;
      restoredMatchIds?: string[];
    };
    switch (e.type) {
      case 'ScoreRecorded':
        if (!p.matchId) break;
        if (p.correction?.rebuildTableau) tableaux();
        out.set(p.matchId, {
          source: e.source,
          author: e.author,
          poolId: p.poolId ?? p.barrageId ?? null,
          sanctioned: p.specialStatus ? (p.fencerId ?? null) : null,
        });
        break;
      case 'ScoreCleared':
        if (p.matchId) out.delete(p.matchId);
        break;
      case 'PoolsGenerated': {
        const round = p.round ?? 1;
        forget(a => a.poolId !== null && (poolRounds.get(a.poolId) ?? 0) >= round);
        for (const pool of p.pools ?? []) poolRounds.set(pool.poolId, round);
        tableaux();
        break;
      }
      case 'FencerReinstated': {
        // Retrait annulé : saisie au statut spécial du tireur, et matchs de tableau rouverts
        const restored = new Set(p.restoredMatchIds);
        forget((a, id) => a.sanctioned === p.fencerId || (a.poolId === null && restored.has(id)));
        break;
      }
      case 'TableauGenerated':
        if (p.group) groups.add(p.group);
        tableau(p.group);
        break;
      case 'TableauCleared':
      case 'TableauStageClosed':
        tableau(p.group);
        break;
    }
  }
  return Object.fromEntries(
    [...out].map(([matchId, { source, author }]) => [matchId, { source, author }])
  );
}
