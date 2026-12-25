/**
 * BPM - Escrime - Diffusion des mises à jour d'arène et persistance d'état (#1240)
 * Extrait de RemoteScoreServer : l'état reste dans le serveur, exposé par accesseurs (contexte).
 * Licensed under GPL-3.0
 */
import type { Arena, ArenaMatch, ArenaUpdate } from '../../shared/types/remote';
import { liveInterruption } from '../../shared/domain/arena/interruption';
import { matchPhase } from '../../shared/domain/match/matchPhase';
import type { RemoteScoreServer } from '../remoteScoreServer';
import { logger, LogCategory, toError } from '../../shared/services/logger';
import { needsLeftHandedSwap } from '../../shared/utils/handedness';
import { notifyScreen } from './remoteActivity';
import { arenaMatchRules, type ArenaRulesContext } from './arenaRules';

type S = RemoteScoreServer;

/** État et services du serveur utilisés par ce module. */
export interface ArenaBroadcastContext extends ArenaRulesContext {
  readonly arenaEventBuffer: S['arenaEventBuffer'];
  readonly arenaMatchQueue: S['arenaMatchQueue'];
  readonly arenaPhotoSentForMatch: S['arenaPhotoSentForMatch'];
  readonly arenaRefereeSelected: S['arenaRefereeSelected'];
  readonly arenaScreenThemes: S['arenaScreenThemes'];
  readonly arenaThemeOverrides: S['arenaThemeOverrides'];
  readonly arenas: S['arenas'];
  readonly db: S['db'];
  readonly EVENT_BUFFER_MAX: S['EVENT_BUFFER_MAX'];
  readonly EVENT_BUFFER_TTL_MS: S['EVENT_BUFFER_TTL_MS'];
  readonly getArena: S['getArena'];
  readonly announced: S['announced'];
  readonly getSessionReferees: S['getSessionReferees'];
  readonly io: S['io'];
  /** Affichage public HTTP (ADR-0065) : reçoit les mêmes mises à jour, projetées */
  readonly publicDisplay?: S['publicDisplay'];
  readonly notifyKioskData: S['notifyKioskData'];
  readonly session: S['session'];
  readonly sessionBlackCardEnabled: S['sessionBlackCardEnabled'];
  readonly sessionCardAnnounce: S['sessionCardAnnounce'];
  readonly sessionCardCorrection: S['sessionCardCorrection'];
  readonly sessionModernRules: S['sessionModernRules'];
  readonly sessionPoolTimerSeconds: S['sessionPoolTimerSeconds'];
  readonly sessionRefereeFeatureEnabled: S['sessionRefereeFeatureEnabled'];
  readonly sessionRestSeconds: S['sessionRestSeconds'];
  readonly sessionShowPhotos: S['sessionShowPhotos'];
  readonly sessionTableTimerSeconds: S['sessionTableTimerSeconds'];
  readonly sessionTheme: S['sessionTheme'];
  readonly sessionWeapon: S['sessionWeapon'];
  /** Rappel Cyrano : envoi DISP quand le match change (#1720). */
  readonly cyranoHook: S['cyranoHook'];
}

/** Clone l'update sans les photos base64 (sans muter l'état partagé de l'arène). */
export function stripPhotosFromUpdate(update: ArenaUpdate): ArenaUpdate {
  const stripFencer = <T extends { photo?: string } | null | undefined>(f: T): T => {
    if (!f || !f.photo) return f;
    const { photo: _photo, ...rest } = f;
    return rest as T;
  };
  const stripMatch = (m: ArenaUpdate['match']): ArenaUpdate['match'] =>
    m ? { ...m, fencerA: stripFencer(m.fencerA), fencerB: stripFencer(m.fencerB) } : m;
  return {
    ...update,
    match: stripMatch(update.match),
    nextMatch: update.nextMatch ? stripMatch(update.nextMatch) : update.nextMatch,
    fencerA: stripFencer(update.fencerA),
    fencerB: stripFencer(update.fencerB),
  };
}

/**
 * Gaucher contre droitier, armes olympiques (#1439) : le gaucher (A, premier appelé)
 * devient rouge et le droitier vert. Couleur réelle, indépendante de l'inversion de vue.
 */
export function arenaLeftHanded(
  match: ArenaUpdate['match'] | null | undefined,
  weapon: string | null | undefined
): boolean {
  return !!match && needsLeftHandedSwap(weapon, match.fencerA, match.fencerB);
}

/**
 * Durée du chrono d'une arène : celle des poules pour un match de poule, sinon celle du tableau
 * (tableau, tableaux de classement, consolante : docs/adr/0078)
 */
export function arenaTimerSeconds(
  match: { poolId?: string | null } | null | undefined,
  poolSeconds: number,
  tableSeconds: number
): number {
  return match?.poolId ? poolSeconds : tableSeconds;
}

/**
 * Match avec sa phase (poule ou tour du tableau) pour les écrans : un seul point pour la diffusion et la
 * lecture de l'arène, les matchs étant construits en de nombreux endroits (#2846).
 */
export function withMatchPhase<T extends ArenaMatch | null | undefined>(
  match: T,
  sessionMatches: ReadonlyArray<{ id: string; poolNumber?: number | null }>
): T {
  if (!match) return match;
  const known = sessionMatches.find(m => m.id === match.id)?.poolNumber;
  return { ...match, ...matchPhase(match, known) };
}

/** Arène sans secret, avec la phase de son match en cours */
export function publicArena(
  arena: Arena,
  sessionMatches: Parameters<typeof withMatchPhase>[1]
): Omit<Arena, 'password' | 'interruption' | 'interruptionMatchId'> & {
  hasPassword: boolean;
  interrupted: boolean;
} {
  const { password, interruption: _motive, interruptionMatchId: _match, ...rest } = arena;
  return {
    ...rest,
    interrupted: !!liveInterruption({
      ...rest,
      interruption: _motive,
      interruptionMatchId: _match,
    }),
    currentMatch: withMatchPhase(rest.currentMatch, sessionMatches),
    hasPassword: !!password,
  };
}

export function broadcastArenaUpdate(
  ctx: ArenaBroadcastContext,
  arenaId: string,
  update: ArenaUpdate
): void {
  const arena = ctx.getArena(arenaId);
  if (arena && update.match !== undefined)
    arena.leftHanded = arenaLeftHanded(update.match, ctx.sessionWeapon);
  // Interruption d'un combat changé ou terminé : oubliée (docs/adr/0105)
  if (arena?.interruption) arena.interruption = liveInterruption(arena);
  const override = ctx.arenaThemeOverrides.get(arenaId);
  const updateWithPhotos: ArenaUpdate = {
    ...update,
    ...(update.match ? { match: withMatchPhase(update.match, ctx.sessionMatches) } : {}),
    swapped: arena?.swapped ?? false,
    leftHanded: arena?.leftHanded ?? false,
    showPhotos: ctx.sessionShowPhotos,
    cyrano: arena?.cyrano ?? null,
    resting: arena?.resting ?? false,
    interrupted: !!arena?.interruption,
    // Heure annoncée de la piste, jamais l'estimée (docs/adr/0079 §9)
    announced: ctx.announced.forArena(arena),
    cardAnnounce: ctx.sessionCardAnnounce,
    cardCorrection: ctx.sessionCardCorrection,
    theme: override?.theme ?? ctx.sessionTheme,
    customTheme: override?.customTheme,
    screenThemes: ctx.arenaScreenThemes.get(arenaId),
    refereeFeatureEnabled: ctx.sessionRefereeFeatureEnabled,
    blackCardEnabled: ctx.sessionBlackCardEnabled,
    referees: ctx.getSessionReferees(),
    timerDuration: arenaTimerSeconds(
      arena?.currentMatch,
      ctx.sessionPoolTimerSeconds,
      ctx.sessionTableTimerSeconds
    ),
    restSeconds: ctx.sessionRestSeconds,
    modernRules: ctx.sessionModernRules,
    refereeSelected: ctx.arenaRefereeSelected.get(arenaId) ?? false,
    // Score limite et rangs du tableau : cartons P de la tablette (#2214)
    ...arenaMatchRules(ctx, update.match ?? arena?.currentMatch),
  };

  // Photos envoyées une seule fois par match : les updates suivants partent sans
  // (les clients qui rejoignent en cours de match reçoivent l'état complet au join_arena)
  const matchId = updateWithPhotos.match?.id;
  let payload = updateWithPhotos;
  if (matchId) {
    if (ctx.arenaPhotoSentForMatch.get(arenaId) === matchId) {
      payload = stripPhotosFromUpdate(updateWithPhotos);
    } else {
      ctx.arenaPhotoSentForMatch.set(arenaId, matchId);
    }
  }

  // Stocker dans le buffer de replay (TTL + max size)
  const now = Date.now();
  let buf = ctx.arenaEventBuffer.get(arenaId) ?? [];
  buf = buf.filter(e => now - e.timestamp < ctx.EVENT_BUFFER_TTL_MS);
  buf.push({ event: payload, timestamp: now });
  if (buf.length > ctx.EVENT_BUFFER_MAX) buf = buf.slice(-ctx.EVENT_BUFFER_MAX);
  ctx.arenaEventBuffer.set(arenaId, buf);

  // Émission limitée à la room de l'arène (les clients join_arena à la connexion) :
  // évite d'envoyer chaque update (photos base64 incluses) à tous les clients de toutes les arènes
  ctx.io.to(`arena:${arenaId}`).emit(`arena:${arenaId}:update`, payload);
  ctx.publicDisplay?.broadcast(arenaId, payload);
  ctx.notifyKioskData();

  notifyScreen({
    kind: 'arena_updated',
    competitionId: ctx.session?.competitionId ?? null,
    arenaId,
    update: payload,
  });
  ctx.cyranoHook?.(arenaId, payload);
}

export function persistArenaState(ctx: ArenaBroadcastContext, arenaId: string): void {
  if (!ctx.session) return;
  try {
    const arena = ctx.arenas.get(arenaId);
    if (!arena) return;
    ctx.db.saveArenaState(arenaId, {
      competitionId: ctx.session.competitionId,
      currentMatch: arena.currentMatch,
      matchQueue: ctx.arenaMatchQueue.get(arenaId) ?? [],
      settings: arena.settings,
      status: arena.status,
    });
  } catch (err) {
    logger.error(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Erreur persistance arène ${arenaId}:`,
      toError(err)
    );
  }
}

/** Champs et méthodes du serveur exposés à ce contexte via liveContext (#1896) */
export const ARENA_BROADCAST_CONTEXT_KEYS = {
  state: [
    'arenaEventBuffer',
    'arenaMatchQueue',
    'arenaPhotoSentForMatch',
    'arenaRefereeSelected',
    'arenaScreenThemes',
    'arenaThemeOverrides',
    'arenas',
    'db',
    'EVENT_BUFFER_MAX',
    'EVENT_BUFFER_TTL_MS',
    'io',
    'publicDisplay',
    'session',
    'announced',
    'sessionBlackCardEnabled',
    'sessionCardAnnounce',
    'sessionCardCorrection',
    'sessionModernRules',
    'sessionPoolTimerSeconds',
    'sessionRefereeFeatureEnabled',
    'sessionRestSeconds',
    'sessionShowPhotos',
    'sessionTableTimerSeconds',
    'sessionTheme',
    'sessionWeapon',
    'cyranoHook',
    // Règles du match (arenaRules.ts, #2214)
    'sessionMatches',
    'sessionPoolMaxScore',
    'sessionTableMaxScore',
    'sessionCategory',
  ],
  methods: ['getArena', 'getSessionReferees', 'notifyKioskData'],
} as const;
