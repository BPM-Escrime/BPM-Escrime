/**
 * BPM - Escrime - Pistes d'une journée en temps réel (#1878) : tableau des pistes,
 * affectation, affectation automatique (port `dayStrips` du poste, docs/adr/0022). Réservations
 * et activation de l'affectation automatique : écrites par les commandes (eventDay.ts, #2134).
 * Affectation automatique : vérifiée toutes les 5 s pour les journées qui l'ont activée.
 * Licensed under GPL-3.0
 */
import { daySegment, playsRound } from '../../shared/domain/dayTimeline/competitionDays';
import type { WaitingWork } from './stripHandover';
import type { DatabaseManager } from '../../database';
import type { DayLiveArena, DayStripBoard } from '../../shared/types/eventDay';
import {
  assignStrip,
  autoAssignStrips,
  buildStripBoard,
  type DayEvent,
  type DayStripServer,
  type TableauCoords,
} from './dayStripBoard';
import { resolveCyranoCoords } from '../cyrano/matchCoords';
import { logger, LogCategory } from '../../shared/services/logger';

export interface DayStripServiceContext {
  db: Pick<DatabaseManager, 'eventDays' | 'stripRules' | 'getCompetition' | 'daySplits'> &
    Parameters<typeof resolveCyranoCoords>[2];
  /** Serveurs distants ouverts, par épreuve */
  getServer: (competitionId: string) => DayStripServer | undefined;
  autoAssignIntervalMs?: number;
}

const AUTO_ASSIGN_MS = 5000;

export interface DayStripService {
  board(dayId: unknown): DayStripBoard | null;
  assign(dayId: unknown, strip: unknown, key: unknown): boolean;
  /** Arènes des épreuves de la journée servies aux tablettes (onglet Salle, docs/adr/0067) */
  arenas(dayId: unknown): DayLiveArena[];
  /** Arrête l'affectation automatique périodique */
  dispose(): void;
}

/** Épreuve répartie (docs/adr/0119 §3) : seul le travail des tours de la journée est proposé */
function restrictToDay(
  db: DayStripServiceContext['db'],
  server: DayStripServer,
  competitionId: string,
  dayId: string,
  coords: TableauCoords
): DayStripServer {
  const splits = db.daySplits.list(competitionId);
  if (splits.length === 0) return server;
  const first = db.eventDays.getCompetitionDayId(competitionId) ?? dayId;
  const segment = daySegment(first, splits, dayId);
  if (!segment) return server;
  const played = (work: WaitingWork): boolean => {
    if (work.kind === 'pool' || work.match.poolId) return segment.pools;
    const { size } = coords(competitionId, work.match);
    return size === null || playsRound(segment, size);
  };
  return {
    hasSession: () => server.hasSession(),
    hasArenaAssignment: arenaId => server.hasArenaAssignment(arenaId),
    canHostStrip: strip => server.canHostStrip(strip),
    getWaitingWork: () => server.getWaitingWork().filter(played),
    moveWorkToArena: (work, strip) => server.moveWorkToArena(work, strip),
    getArenas: () => server.getArenas(),
  };
}

export function createDayStripService(ctx: DayStripServiceContext): DayStripService {
  const { db } = ctx;
  const coords: TableauCoords = (competitionId, match) => {
    if (match.poolId) {
      const pool = Number(resolveCyranoCoords(match, competitionId, db).poulTab);
      return { size: null, number: null, pool: Number.isInteger(pool) && pool > 0 ? pool : null };
    }
    const c = resolveCyranoCoords({ ...match, isTableau: true }, competitionId, db);
    const size = Number(/^A(\d+)$/.exec(c.poulTab)?.[1]);
    return { size: Number.isInteger(size) && size > 0 ? size : null, number: c.matchNum };
  };
  const eventsOf = (dayId: string): DayEvent[] =>
    (db.eventDays.getDay(dayId)?.competitionIds ?? []).flatMap(id => {
      const server = ctx.getServer(id);
      if (!server) return [];
      return [
        {
          competitionId: id,
          title: db.getCompetition(id)?.title ?? id,
          server: restrictToDay(db, server, id, dayId, coords),
        },
      ];
    });
  const stripCountOf = (dayId: string) => db.eventDays.getDay(dayId)?.stripCount ?? 0;

  const board = (dayId: unknown): DayStripBoard | null => {
    if (typeof dayId !== 'string' || !db.eventDays.getDay(dayId)) return null;
    return buildStripBoard(
      stripCountOf(dayId),
      db.stripRules.getStripRules(dayId),
      db.stripRules.getAutoAssign(dayId),
      eventsOf(dayId),
      coords
    );
  };

  const assign = (dayId: unknown, strip: unknown, key: unknown): boolean => {
    if (typeof dayId !== 'string' || typeof key !== 'string') return false;
    const n = Number(strip);
    if (!Number.isInteger(n) || n < 1 || n > stripCountOf(dayId)) return false;
    const ok = assignStrip(
      n,
      key,
      db.stripRules.getStripRules(dayId)[n],
      eventsOf(dayId),
      coords,
      stripCountOf(dayId)
    );
    if (ok) logger.info(LogCategory.NETWORK, `Journée ${dayId} : piste ${n} affectée (${key})`);
    return ok;
  };

  const timer = setInterval(() => {
    for (const dayId of db.stripRules.listAutoAssignDays()) {
      try {
        const done = autoAssignStrips(
          stripCountOf(dayId),
          db.stripRules.getStripRules(dayId),
          eventsOf(dayId),
          coords
        );
        for (const d of done)
          logger.info(LogCategory.NETWORK, `Journée ${dayId} : piste ${d.strip} → ${d.key} (auto)`);
      } catch (err) {
        logger.warn(LogCategory.NETWORK, `Journée ${dayId} : affectation automatique`, err);
      }
    }
  }, ctx.autoAssignIntervalMs ?? AUTO_ASSIGN_MS);
  timer.unref?.();
  const arenas = (dayId: unknown): DayLiveArena[] => {
    if (typeof dayId !== 'string') return [];
    return eventsOf(dayId).flatMap(e =>
      e.server.hasSession()
        ? e.server.getArenas().map(a => ({ competitionId: e.competitionId, ...a }))
        : []
    );
  };

  return { board, assign, arenas, dispose: () => clearInterval(timer) };
}
