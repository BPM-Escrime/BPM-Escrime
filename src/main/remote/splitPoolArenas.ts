/**
 * BPM - Escrime - Poule dédoublée sur les arènes du serveur distant (docs/adr/0074 §8, lot 2 de
 * #2714) : pistes déduites des matchs, série de chaque arène, match suivant, arènes en attente.
 * Les règles sont dans shared/domain/pools ; ici, la lecture de l'état du serveur.
 * Licensed under GPL-3.0
 */
import type { ArenaMatch } from '../../shared/types/remote';
import { MatchStatus, type Match } from '../../shared/types';
import type { SessionMatch } from './types';
import { baseArenaId } from './arenaSlots';
import { stripsFromMatches } from '../../shared/domain/pools/splitPool';
import {
  fencersOnStrip,
  nextSeriesBout,
  seriesBouts,
  type NextSeriesBout,
} from '../../shared/domain/pools/splitPoolQueue';
import type { ArenaQueueContext } from './arenaQueue';
import { logger, LogCategory } from '../../shared/services/logger';

export type SplitPoolContext = Pick<
  ArenaQueueContext,
  | 'arenas'
  | 'sessionMatches'
  | 'sessionMatchScores'
  | 'poolMatchArenaOverrides'
  | 'isMatchPlayable'
  | 'isInActiveWave'
>;

const poolKey = (m: SessionMatch): string =>
  m.poolId || m.pool?.id || `pool-${m.poolNumber || m.number}`;

const isFinished = (status: unknown): boolean =>
  status === MatchStatus.FINISHED || status === 'finished';

/** Matchs d'une poule en mémoire, scores de la séance appliqués */
function poolMatchesOf(ctx: SplitPoolContext, poolId: string): SessionMatch[] {
  return ctx.sessionMatches
    .filter((m: SessionMatch) => !m.isTableau && poolKey(m) === poolId)
    .map((m: SessionMatch) => {
      const u = ctx.sessionMatchScores.get(m.id);
      return u ? { ...m, ...u } : m;
    });
}

/** Pistes d'une poule dédoublée, déduites de ses matchs ; [] : poule ordinaire */
export function splitPoolStrips(ctx: SplitPoolContext, poolId: string | undefined): number[] {
  return poolId ? stripsFromMatches(poolMatchesOf(ctx, poolId)) : [];
}

export const isSplitSessionPool = (ctx: SplitPoolContext, poolId: string | undefined): boolean =>
  splitPoolStrips(ctx, poolId).length > 0;

/** Arène d'un match de poule dédoublée : déplacement du tableau des pistes, sinon sa piste */
export function seriesArenaOf(
  ctx: SplitPoolContext,
  m: { id: string; strip?: number }
): string | null {
  const override = ctx.poolMatchArenaOverrides.get(m.id);
  if (override) return baseArenaId(override);
  return m.strip ? `arena${m.strip}` : null;
}

/** Arènes d'une poule dédoublée, une par série, dans l'ordre des numéros de match */
export function splitPoolArenaIds(ctx: SplitPoolContext, poolId: string): string[] {
  const out: string[] = [];
  const sorted = poolMatchesOf(ctx, poolId).sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  for (const m of sorted) {
    const id = seriesArenaOf(ctx, m);
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Matchs de la série d'une arène, dans l'ordre des numéros */
export function arenaSeries(
  ctx: SplitPoolContext,
  arenaId: string,
  poolId: string
): SessionMatch[] {
  const base = baseArenaId(arenaId);
  return seriesBouts(poolMatchesOf(ctx, poolId), m => seriesArenaOf(ctx, m) === base);
}

const arenaMatchDone = (ctx: SplitPoolContext, m: ArenaMatch): boolean =>
  m.status === 'finished' || isFinished(ctx.sessionMatchScores.get(m.id)?.status);

/** Tireurs en piste pour une arène : matchs chargés et pas finis des autres arènes de la poule */
export function fencersBusyElsewhere(
  ctx: SplitPoolContext,
  arenaId: string,
  poolId: string
): Set<string> {
  const others = [...ctx.arenas.values()]
    .filter(a => a.id !== arenaId && a.currentMatch?.poolId === poolId)
    .map(a => a.currentMatch!)
    .filter(m => !arenaMatchDone(ctx, m));
  return fencersOnStrip(others);
}

/**
 * Match suivant de la série d'une arène (docs/adr/0074 §8) : premier match restant de la série
 * sans tireur en piste ; `waiting` si tous sont bloqués ; `done` si la série est jouée.
 * `skipId` : match courant de l'arène, jamais rechargé.
 */
export function nextSplitBout(
  ctx: SplitPoolContext,
  arenaId: string,
  poolId: string,
  skipId?: string
): NextSeriesBout<SessionMatch> {
  return nextSeriesBout(
    arenaSeries(ctx, arenaId, poolId),
    m =>
      m.id !== skipId &&
      !isFinished(m.status) &&
      ctx.isInActiveWave(m) &&
      ctx.isMatchPlayable(m as unknown as Match),
    fencersBusyElsewhere(ctx, arenaId, poolId)
  );
}

/** Match de série chargé sur une arène : piste et arbitre de la série (docs/adr/0074 §5) */
export function toSeriesArenaMatch(
  m: SessionMatch,
  poolId: string,
  referee: { id: string; name: string } | null
): ArenaMatch {
  return {
    id: m.id,
    poolId,
    fencerA: m.fencerA!,
    fencerB: m.fencerB!,
    scoreA: 0,
    scoreB: 0,
    status: 'not_started',
    startTime: null,
    endTime: null,
    ...(m.strip ? { strip: m.strip } : {}),
    ...(referee ? { referee } : {}),
  };
}

/** Arènes de la poule en attente d'un tireur, à relancer quand une autre arène bouge */
export function waitingSiblings(ctx: SplitPoolContext, poolId: string, arenaId: string): string[] {
  return [...ctx.arenas.values()]
    .filter(a => a.id !== arenaId && a.waiting && a.activePoolId === poolId)
    .map(a => a.id);
}

/** Arbitre d'un match de série : celui du match, sinon celui de sa série (docs/adr/0074 §5) */
export function seriesReferee(
  ctx: ArenaQueueContext,
  m: SessionMatch
): { id: string; name: string } | null {
  return (
    ctx.resolveReferee(m.refereeId ?? m.referee?.id) ?? ctx.resolvePoolReferee(m.poolId, m.strip)
  );
}

const relaunching = new Set<string>();

/**
 * Relance les arènes de la poule en attente d'un tireur (docs/adr/0074 §8) : une autre arène a
 * fini, libéré ou changé de match. Seule une arène qui a désormais un match jouable est relancée.
 */
export function relaunchWaitingSiblings(
  ctx: ArenaQueueContext,
  poolId: string,
  arenaId: string
): void {
  for (const id of waitingSiblings(ctx, poolId, arenaId)) {
    // Relancée entre-temps par une autre (relance imbriquée) : n'attend plus
    if (relaunching.has(id) || !ctx.arenas.get(id)?.waiting) continue;
    if (nextSplitBout(ctx, id, poolId).kind !== 'match') continue;
    relaunching.add(id);
    try {
      ctx.loadNextMatch(id);
    } finally {
      relaunching.delete(id);
    }
  }
}

/**
 * Match suivant d'une arène de poule dédoublée (docs/adr/0074 §8) : les arènes en attente passent
 * d'abord (le tireur qui sort de piste est le leur), puis la série de l'arène ; rien de jouable
 * mais des matchs restants : l'arène attend. `done` : série jouée, la suite (file, arène libre)
 * revient à l'appelant.
 */
export function loadNextSplitBout(
  ctx: ArenaQueueContext,
  arenaId: string,
  poolId: string,
  currentMatchId: string | undefined
): 'loaded' | 'waiting' | 'done' {
  relaunchWaitingSiblings(ctx, poolId, arenaId);
  const next = nextSplitBout(ctx, arenaId, poolId, currentMatchId);
  if (next.kind === 'match') {
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Poule dédoublée ${poolId} : match ${next.match.id} sur arène ${arenaId}`
    );
    ctx.assignMatchToArena(
      arenaId,
      toSeriesArenaMatch(next.match, poolId, seriesReferee(ctx, next.match))
    );
    // Match quitté sans être fini (match suivant demandé, match libéré) : ses tireurs sortent de piste
    relaunchWaitingSiblings(ctx, poolId, arenaId);
    return 'loaded';
  }
  if (next.kind === 'done') return 'done';
  logger.info(
    LogCategory.NETWORK,
    `[RemoteScoreServer] Poule dédoublée ${poolId} : arène ${arenaId} en attente d'un tireur`
  );
  const arena = ctx.arenas.get(arenaId);
  if (arena) arena.activePoolId = poolId;
  ctx.updateArena(arenaId, { currentMatch: null, status: 'idle', startTime: null, waiting: true });
  ctx.persistArenaState(arenaId);
  // Match quitté sans être fini : ses tireurs sortent de piste
  relaunchWaitingSiblings(ctx, poolId, arenaId);
  return 'waiting';
}

/**
 * Poules dédoublées réparties pendant la séance (#1037) : chaque arène de leurs pistes reçoit le
 * match suivant de sa série, ou attend ; piste occupée par une autre poule : en file.
 */
export function loadSplitPools(ctx: ArenaQueueContext, targets: Map<string, string[]>): void {
  for (const [poolId, ids] of targets) {
    for (const arenaId of ids) {
      const arena = ctx.arenas.get(arenaId);
      if (!arena || (ctx.arenaHomePoolId(arena) ?? arena.activePoolId) === poolId) continue;
      const queue = ctx.arenaMatchQueue.get(arenaId) || [];
      if (queue.some(m => m.poolId === poolId)) continue;
      const next = nextSplitBout(ctx, arenaId, poolId);
      if (next.kind !== 'match') {
        if (!arena.currentMatch) {
          arena.activePoolId = poolId;
          if (next.kind === 'waiting') arena.waiting = true;
        }
        continue;
      }
      const am = toSeriesArenaMatch(next.match, poolId, seriesReferee(ctx, next.match));
      if (arena.currentMatch) ctx.arenaMatchQueue.set(arenaId, [...queue, am]);
      else ctx.assignMatchToArena(arenaId, am);
    }
  }
}

/** Poule entièrement terminée en base (tous ses matchs FINISHED) : son id, sinon null */
export function poolCompletedInDb(ctx: ArenaQueueContext, poolId: string): string | null {
  if (ctx.isTrainingMode) return null;
  try {
    const all = ctx.db.getMatchesByPool(poolId);
    return all.length > 0 && all.every(m => m.status === MatchStatus.FINISHED) ? poolId : null;
  } catch (e) {
    logger.warn(LogCategory.NETWORK, '[RemoteScoreServer] pool completion check failed:', e);
    return null;
  }
}
