/**
 * BPM - Escrime - Horaire annoncé sur le réseau (#2702, docs/adr/0079 §9)
 * Le serveur distant lit la dernière version publiée par le port du moteur (readAnnouncedSchedule)
 * et ne fait que choisir des blocs avec le domaine : jamais l'heure estimée ni l'heure prévue.
 * Licensed under GPL-3.0
 */
import type { DatabaseManager } from '../../database';
import type { AnnouncedSchedule } from '../../shared/types/eventDay';
import type { Arena, ArenaAnnounced } from '../../shared/types/remote';
import type { RemoteScoreServer } from '../remoteScoreServer';
import type { FencerAnnouncedPool } from './fencerSchedule';
import {
  announcedPoolBlock,
  announcedStripBlock,
} from '../../shared/domain/dayPlan/announcedSchedule';
import { readAnnouncedSchedule } from '../engine/commands/dayPlan';
import { readPools } from '../engine/commands/sessionView';
import type { CommandContext } from '../engine/commands/context';

/** Horaire annoncé de l'épreuve de la session ; null sans session, en entraînement ou sans version */
export function readSessionAnnounced(
  db: Pick<DatabaseManager, 'eventDays' | 'dayPlans' | 'daySplits'>,
  competitionId: string | null | undefined,
  isTrainingMode: boolean
): AnnouncedSchedule | null {
  if (!competitionId || isTrainingMode) return null;
  try {
    return readAnnouncedSchedule(db, competitionId);
  } catch {
    // Jamais d'heure plutôt qu'une heure fausse : la lecture ne doit pas gêner l'arbitrage
    return null;
  }
}

/**
 * Bloc annoncé d'une arène : le numéro de l'arène est celui de la piste (une sous-piste porte
 * le numéro de sa piste, arenaSlots.ts). Null sans horaire ou sans bloc en cours ou suivant.
 */
export function arenaAnnounced(
  schedule: AnnouncedSchedule | null,
  arenaNumber: number | undefined,
  now: number
): ArenaAnnounced | null {
  if (!schedule || !arenaNumber) return null;
  const b = announcedStripBlock(schedule, arenaNumber, now);
  return b ? { kind: b.kind, index: b.index, start: b.start } : null;
}

/**
 * Poule annoncée d'un tireur (page publique du tireur, docs/adr/0079 §9) : bloc de sa poule dans
 * la dernière version publiée, par les numéros de poule de l'épreuve. Null sans horaire, sans
 * poule du tireur ou sans bloc publié pour elle (jamais d'heure estimée).
 */
export function announcedPoolOfFencer(
  db: Pick<DatabaseManager, 'getSessionState' | 'getPhasesByCompetition' | 'getPoolsByPhase'>,
  schedule: AnnouncedSchedule | null,
  fencerId: string
): FencerAnnouncedPool | null {
  if (!schedule) return null;
  try {
    const pools = readPools({ db } as unknown as CommandContext, schedule.competitionId);
    const index = pools.findIndex(p => p.fencers?.some(f => f.id === fencerId));
    if (index < 0) return null;
    const numbers = pools.map((p, i) => p.number ?? i + 1);
    const number = numbers[index];
    const block = announcedPoolBlock(schedule, number, numbers);
    return block ? { number, strips: [...block.strips], start: block.start } : null;
  } catch {
    return null;
  }
}

type S = RemoteScoreServer;

/** État et services du serveur utilisés par l'horaire annoncé (liveContext, #1896) */
export interface AnnouncedSource {
  readonly arenas: S['arenas'];
  readonly db: S['db'];
  readonly isTrainingMode: S['isTrainingMode'];
  readonly session: S['session'];
  readonly broadcastArenaUpdate: S['broadcastArenaUpdate'];
  readonly notifyKioskData: S['notifyKioskData'];
}

export const ANNOUNCED_CONTEXT_KEYS = {
  state: ['arenas', 'db', 'isTrainingMode', 'session'],
  methods: ['broadcastArenaUpdate', 'notifyKioskData'],
} as const;

/** Horaire annoncé mémorisé : relu après une publication, ou au bout de ce délai */
const ANNOUNCED_TTL_MS = 10_000;

/**
 * Horaire annoncé vu par le serveur distant d'une épreuve (docs/adr/0079 §9) : dernière version
 * publiée lue par le port du moteur, bloc de chaque piste, rediffusion à la publication. Le
 * serveur ne calcule rien d'autre que le choix du bloc (domaine).
 */
export class AnnouncedSchedules {
  private cache: { competitionId: string; at: number; schedule: AnnouncedSchedule | null } | null =
    null;

  constructor(private readonly src: AnnouncedSource) {}

  /** Horaire annoncé de l'épreuve de la session ; null sans session, en entraînement ou sans version */
  schedule(): AnnouncedSchedule | null {
    const { session, isTrainingMode, db } = this.src;
    const competitionId = session?.competitionId;
    if (!competitionId || isTrainingMode) return null;
    const now = Date.now();
    const c = this.cache;
    if (c && c.competitionId === competitionId && now - c.at < ANNOUNCED_TTL_MS) return c.schedule;
    const schedule = readSessionAnnounced(db, competitionId, isTrainingMode);
    this.cache = { competitionId, at: now, schedule };
    return schedule;
  }

  /** Bloc annoncé de la piste d'une arène ; null : rien à afficher */
  forArena(arena: Pick<Arena, 'number'> | null | undefined): ArenaAnnounced | null {
    return arenaAnnounced(this.schedule(), arena?.number, Date.now());
  }

  /**
   * Une version du plan de la journée vient d'être publiée : le kiosque relit l'horaire annoncé,
   * les écrans d'arène et les tablettes reçoivent le nouveau bloc de leur piste.
   */
  changed(): void {
    this.cache = null;
    const { session, isTrainingMode, arenas } = this.src;
    this.src.notifyKioskData();
    if (!session || isTrainingMode) return;
    for (const [arenaId, arena] of arenas) {
      this.src.broadcastArenaUpdate(arenaId, {
        arenaId,
        match: arena.currentMatch,
        scoreA: arena.currentMatch?.scoreA,
        scoreB: arena.currentMatch?.scoreB,
        status: arena.status,
      });
    }
  }
}

export function createAnnounced(
  read: (keys: typeof ANNOUNCED_CONTEXT_KEYS) => AnnouncedSource
): AnnouncedSchedules {
  return new AnnouncedSchedules(read(ANNOUNCED_CONTEXT_KEYS));
}
