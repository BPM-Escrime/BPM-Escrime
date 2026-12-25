/**
 * BPM - Escrime - Gestionnaires Socket.IO (connexion, arènes, écrans, équipes) (#1240)
 * Extrait de RemoteScoreServer : l'état reste dans le serveur, exposé par accesseurs (contexte).
 * Licensed under GPL-3.0
 */
import { liveInterruption } from '../../shared/domain/arena/interruption';
import type { Arena } from '../../shared/types/remote';
import { deviceIdOf, refuseSeat, seatTaken } from './refereeSeat';
import type { Socket } from 'socket.io';
import type { CardReason } from '../../shared/types';
import { normalizeIp, isLoopbackAddress } from './network';
import type { RemoteScoreServer } from '../remoteScoreServer';
import { logger, LogCategory } from '../../shared/services/logger';
import { recordRemoteEvent } from './remoteEvents';
import { isCyranoMasterOnline } from './cyranoLock';
import {
  advanceTeamBout,
  broadcastTeamArena,
  cancelTeamArenaCard,
  type TeamCardTarget,
  giveTeamArenaCard,
  giveTeamArenaRelayCard,
  giveTeamArenaPassivityCard,
  teamArenaElapsedSec,
} from './teamArena';
import { cardRefusal, teamRefusal } from './teamCommand';
import { arenaMatchRules, type ArenaRulesContext } from './arenaRules';

type S = RemoteScoreServer;

/** État et services du serveur utilisés par ce module (accesseurs : valeurs toujours à jour). */
export interface SocketHandlersContext extends ArenaRulesContext {
  readonly MAX_SOCKETS_PER_IP: S['MAX_SOCKETS_PER_IP'];
  readonly SOCKET_EVENTS_PER_SEC: S['SOCKET_EVENTS_PER_SEC'];
  readonly SOCKET_EVENT_BURST: S['SOCKET_EVENT_BURST'];
  readonly arenaCards: S['arenaCards'];
  readonly arenaEventBuffer: S['arenaEventBuffer'];
  readonly arenaRefereeSelected: S['arenaRefereeSelected'];
  readonly arenaScreenThemes: S['arenaScreenThemes'];
  readonly arenaThemeOverrides: S['arenaThemeOverrides'];
  readonly broadcastClientList: S['broadcastClientList'];
  readonly buildDashboardSnapshot: S['buildDashboardSnapshot'];
  readonly checkArenaAuth: S['checkArenaAuth'];
  readonly checkSocketArenaAuth: S['checkSocketArenaAuth'];
  readonly connectedClients: S['connectedClients'];
  readonly cyranoTeamHook: S['cyranoTeamHook'];
  readonly db: S['db'];
  readonly getArena: S['getArena'];
  readonly announced: S['announced'];
  readonly getPublicTeamArenaState: S['getPublicTeamArenaState'];
  readonly getSessionReferees: S['getSessionReferees'];
  readonly handleArenaControl: S['handleArenaControl'];
  readonly handleDisconnect: S['handleDisconnect'];
  readonly io: S['io'];
  readonly isTrainingMode: S['isTrainingMode'];
  readonly kioskThemeVariables: S['kioskThemeVariables'];
  readonly peekNextMatch: S['peekNextMatch'];
  readonly screenLabels: S['screenLabels'];
  readonly clients: S['clients'];
  readonly logDiag: S['logDiag'];
  readonly session: S['session'];
  readonly sessionBlackCardEnabled: S['sessionBlackCardEnabled'];
  readonly sessionCardAnnounce: S['sessionCardAnnounce'];
  readonly sessionCardCorrection: S['sessionCardCorrection'];
  readonly sessionMultiAccess: S['sessionMultiAccess'];
  readonly sessionPoolTimerSeconds: S['sessionPoolTimerSeconds'];
  readonly sessionRefereeFeatureEnabled: S['sessionRefereeFeatureEnabled'];
  readonly sessionRestSeconds: S['sessionRestSeconds'];
  readonly sessionShowPhotos: S['sessionShowPhotos'];
  readonly sessionTableTimerSeconds: S['sessionTableTimerSeconds'];
  readonly sessionTheme: S['sessionTheme'];
  readonly socketsPerIp: S['socketsPerIp'];
  readonly teamArenaState: S['teamArenaState'];
  readonly trainingCustomRules: S['trainingCustomRules'];
}

/** Place d'arbitrage d'une piste : refusée à un second appareil (ADR-0101) */
function takeSeat(
  ctx: SocketHandlersContext,
  socket: Socket,
  seat: string,
  rawDeviceId: unknown
): boolean {
  const deviceId = deviceIdOf(rawDeviceId, socket.id);
  const sockets = ctx.io.sockets?.sockets?.values() ?? [];
  // Entraînement : le lobby attribue les pistes et permet de les reprendre (#1500)
  if (
    !ctx.sessionMultiAccess &&
    !ctx.isTrainingMode &&
    seatTaken(sockets, seat, deviceId, socket.id)
  ) {
    logger.info(LogCategory.NETWORK, `Appareil refusé, place prise : ${seat}`);
    refuseSeat(socket);
    return false;
  }
  Object.assign((socket.data ??= {}), { refereeSeat: seat, refereeDeviceId: deviceId });
  return true;
}

/** Motif d'interruption : à la seule tablette arbitre authentifiée (docs/adr/0105) */
function sendInterruption(socket: Socket, data: { arenaId: string; role?: string }, arena: Arena) {
  const held = data.role === 'referee' ? liveInterruption(arena) : null;
  if (held)
    socket.emit(`arena:${data.arenaId}:interruption`, {
      ...held,
      matchId: arena.currentMatch?.id,
    });
}

export function setupSocketHandlers(ctx: SocketHandlersContext): void {
  ctx.io.on('connection', (socket: Socket) => {
    logger.info(LogCategory.NETWORK, 'Client connected:', socket.id);

    // Toute exception d'un handler reste locale : sans ce garde, une donnée nulle
    // (ex. `join_arena` null) remonte en uncaughtException et gèle l'app (#993).
    const rawOn = socket.on.bind(socket);
    socket.on = ((event: string, handler: (...args: unknown[]) => unknown) =>
      rawOn(event, (...args: unknown[]) => {
        try {
          return handler(...args);
        } catch (err) {
          ctx.logDiag(
            `[Sécurité] Événement socket « ${event} » rejeté : ${(err as Error)?.message}`
          );
        }
      })) as typeof socket.on;
    socket.on('error', (err: Error) => {
      logger.error(LogCategory.NETWORK, 'Socket.IO error', undefined, [socket.id, err?.message]);
    });

    // Plafond de connexions simultanées par IP
    const clientIp = normalizeIp(socket.handshake?.address);
    const count = (ctx.socketsPerIp.get(clientIp) ?? 0) + 1;
    if (count > ctx.MAX_SOCKETS_PER_IP && !isLoopbackAddress(clientIp)) {
      ctx.logDiag(`[Sécurité] Trop de connexions socket depuis ${clientIp} — refusée`);
      socket.disconnect(true);
      return;
    }
    ctx.socketsPerIp.set(clientIp, count);
    socket.on('disconnect', () => {
      const n = (ctx.socketsPerIp.get(clientIp) ?? 1) - 1;
      if (n <= 0) ctx.socketsPerIp.delete(clientIp);
      else ctx.socketsPerIp.set(clientIp, n);
    });

    // Seau à jetons : rafale de SOCKET_EVENT_BURST, recharge SOCKET_EVENTS_PER_SEC/s
    let tokens = ctx.SOCKET_EVENT_BURST;
    let lastRefill = Date.now();
    socket.use?.((_packet: unknown, next: (err?: Error) => void) => {
      const now = Date.now();
      tokens = Math.min(
        ctx.SOCKET_EVENT_BURST,
        tokens + ((now - lastRefill) / 1000) * ctx.SOCKET_EVENTS_PER_SEC
      );
      lastRefill = now;
      if (tokens < 1) {
        ctx.logDiag(`[Sécurité] Flood socket depuis ${clientIp} — déconnecté`);
        socket.disconnect(true);
        return;
      }
      tokens -= 1;
      next();
    });

    // Gestion des arènes
    socket.on(
      'join_arena',
      (data: { arenaId: string; role?: string; lastSeen?: number; deviceId?: string }) => {
        if (!data || typeof data.arenaId !== 'string' || !data.arenaId) return;
        logger.info(
          LogCategory.NETWORK,
          `Client ${socket.id} joining arena ${data.arenaId} as ${data.role || 'spectator'}`
        );
        if (data.role === 'referee') {
          if (!ctx.checkArenaAuth(data.arenaId, socket.handshake.headers.cookie as string)) {
            socket.emit('auth_error', { message: 'Authentification requise' });
            socket.disconnect(true);
            return;
          }
          if (!takeSeat(ctx, socket, `arena:${data.arenaId}`, data.deviceId)) return;
          // Tablette présente sur l'arène : sa sous-piste lui reste (#2300)
          (socket.data ??= {}).refereeArenaId = data.arenaId;
        }
        socket.join(`arena:${data.arenaId}`);

        const arena = ctx.getArena(data.arenaId);
        if (!arena && ctx.session) {
          // Arène inconnue mais session active → débloquer l'arbitre
          socket.emit(`arena:${data.arenaId}:update`, {
            arenaId: data.arenaId,
            match: null,
            status: 'idle',
            showPhotos: ctx.sessionShowPhotos,
            cardAnnounce: ctx.sessionCardAnnounce,
            cardCorrection: ctx.sessionCardCorrection,
            theme: ctx.sessionTheme,
            refereeFeatureEnabled: ctx.sessionRefereeFeatureEnabled,
            blackCardEnabled: ctx.sessionBlackCardEnabled,
            referees: ctx.getSessionReferees(),
          });
        }
        if (arena) {
          const override = ctx.arenaThemeOverrides.get(data.arenaId);

          // Replay des événements manqués si lastSeen fourni
          if (data.lastSeen && data.lastSeen > 0) {
            const buf = ctx.arenaEventBuffer.get(data.arenaId) ?? [];
            const missed = buf.filter(e => e.timestamp > data.lastSeen!);
            if (missed.length > 0) {
              socket.emit(`arena:${data.arenaId}:replay`, {
                events: missed.map(e => e.event),
              });
              sendInterruption(socket, data, arena);
              return; // pas besoin d'envoyer l'état courant séparément
            }
          }

          // Sinon : état courant complet
          const isPoolMatch = !!arena.currentMatch?.poolId;
          socket.emit(`arena:${data.arenaId}:update`, {
            arenaId: data.arenaId,
            match: arena.currentMatch,
            scoreA: arena.currentMatch?.scoreA,
            scoreB: arena.currentMatch?.scoreB,
            // Chrono du match en cours (repris après un redémarrage, #1829)
            ...(arena.status === 'in_progress' && arena.currentMatch?.clockSeconds !== undefined
              ? { time: arena.currentMatch.clockSeconds, timerStatus: 'paused' as const }
              : {}),
            status: arena.status,
            interrupted: !!liveInterruption(arena),
            swapped: arena.swapped ?? false,
            leftHanded: arena.leftHanded ?? false,
            showPhotos: ctx.sessionShowPhotos,
            cardAnnounce: ctx.sessionCardAnnounce,
            cardCorrection: ctx.sessionCardCorrection,
            theme: override?.theme ?? ctx.sessionTheme,
            customTheme: override?.customTheme,
            screenThemes: ctx.arenaScreenThemes.get(data.arenaId),
            fencerA: arena.currentMatch?.fencerA,
            fencerB: arena.currentMatch?.fencerB,
            // Cartons en cours : un overlay rechargé les retrouve (#2845)
            cardsA: ctx.arenaCards.get(data.arenaId)?.cardsA ?? [],
            cardsB: ctx.arenaCards.get(data.arenaId)?.cardsB ?? [],
            refereeFeatureEnabled: ctx.sessionRefereeFeatureEnabled,
            blackCardEnabled: ctx.sessionBlackCardEnabled,
            referees: ctx.getSessionReferees(),
            refereeSelected: ctx.arenaRefereeSelected.get(data.arenaId) ?? false,
            // Heure annoncée de la piste, jamais l'estimée (docs/adr/0079 §9)
            announced: ctx.announced.forArena(arena),
            timerDuration: isPoolMatch ? ctx.sessionPoolTimerSeconds : ctx.sessionTableTimerSeconds,
            restSeconds: ctx.sessionRestSeconds,
            // Score limite et rangs du tableau : cartons P de la tablette (#2214)
            ...arenaMatchRules(ctx, arena.currentMatch),
            ...(ctx.isTrainingMode && ctx.trainingCustomRules
              ? { trainingCustomRules: ctx.trainingCustomRules }
              : {}),
            ...(arena.status === 'finished' && {
              nextMatch: ctx.peekNextMatch(data.arenaId),
            }),
          });
          sendInterruption(socket, data, arena);
        }
      }
    );

    socket.on('join_pool', (data: { arenaId: string }) => {
      if (!data || typeof data.arenaId !== 'string' || !data.arenaId) return;
      socket.join(`pool:${data.arenaId}`);
      const poolTheme = ctx.arenaScreenThemes.get(data.arenaId)?.pool;
      if (poolTheme) {
        socket.emit('server:command', { type: 'pool:theme', variables: poolTheme.variables });
      }
    });

    socket.on('dashboard:subscribe', () => {
      socket.join('dashboard');
      // Envoyer l'état courant immédiatement
      const snapshot = ctx.buildDashboardSnapshot();
      if (snapshot) {
        socket.emit('rankings:update', { rankings: snapshot.rankings });
        socket.emit('pools:update', { pools: snapshot.pools });
        socket.emit('matches:update', { matches: snapshot.liveMatches });
      }
    });

    socket.on(
      'arena_control',
      (data: { arenaId: string; action: string; scoreA?: number; scoreB?: number }) => {
        if (!data || typeof data !== 'object') return;
        // toggle_swap : inversion d'affichage déclenchée par l'écran d'arène (sans cookie)
        if (data.action !== 'toggle_swap' && !ctx.checkSocketArenaAuth(socket, data.arenaId)) {
          return;
        }
        ctx.handleArenaControl(socket, data);
      }
    );

    // Enregistrement client TV/affichage pour la télécommande
    socket.on(
      'client:register',
      (data: {
        clientType: 'arena' | 'kiosk' | 'public' | 'pool' | 'dashboard' | 'lobby' | 'referee';
        arenaId?: string;
        userAgent?: string;
        screenId?: string;
      }) => {
        if (!data || typeof data !== 'object') return;
        const now = new Date().toISOString();
        const screenId = data.screenId;
        const label = screenId ? ctx.screenLabels.get(screenId) : undefined;
        const swapped = !!screenId && ctx.clients.screenSwaps.has(screenId);
        ctx.connectedClients.set(socket.id, {
          socketId: socket.id,
          clientType: data.clientType ?? 'arena',
          arenaId: data.arenaId,
          ip: normalizeIp(socket.handshake.address),
          userAgent: data.userAgent ?? '',
          connectedAt: now,
          lastSeen: now,
          label,
          screenId,
          swapped,
        });
        // Toujours envoyé : un écran resté inversé après redémarrage du serveur est rétabli
        if (['arena', 'referee', 'public'].includes(data.clientType)) {
          socket.emit('server:command', { type: 'swap', swapped });
        }
        if (data.clientType === 'kiosk' && ctx.kioskThemeVariables) {
          socket.emit('server:command', {
            type: 'kiosk:theme',
            variables: ctx.kioskThemeVariables,
          });
        }
        if (data.arenaId && (data.clientType === 'referee' || data.clientType === 'public')) {
          const screenTheme = ctx.arenaScreenThemes.get(data.arenaId)?.[data.clientType];
          if (screenTheme) {
            socket.emit('server:command', {
              type: `${data.clientType}:theme`,
              variables: screenTheme.variables,
            });
          }
        }
        ctx.broadcastClientList();
      }
    );

    socket.on('client:pong', () => {
      const client = ctx.connectedClients.get(socket.id);
      if (client) {
        client.lastSeen = new Date().toISOString();
      }
    });

    // ── Format arène Sabre Laser équipe : saisie temps réel ────────────────────
    // Room dédiée `team-arena:{arenaId}`, événements `team_*` — aucun recouvrement
    // avec les événements `arena_control`/`join_arena` du scoring individuel.
    socket.on('join_team_arena', (data: { arenaId: string; role?: string; deviceId?: string }) => {
      if (!data || typeof data.arenaId !== 'string' || !data.arenaId) return;
      if (
        data.role === 'referee' &&
        !ctx.checkArenaAuth(data.arenaId, socket.handshake.headers.cookie as string)
      ) {
        socket.emit('auth_error', { message: 'Authentification requise' });
        socket.disconnect(true);
        return;
      }
      if (
        data.role === 'referee' &&
        !takeSeat(ctx, socket, `team-arena:${data.arenaId}`, data.deviceId)
      )
        return;
      socket.join(`team-arena:${data.arenaId}`);
      socket.emit('team_arena_state', ctx.getPublicTeamArenaState(data.arenaId));
    });

    // Touche (simple, ou zone A/B/C = 1/3/5 en mode points) — assaut plafonné
    // à 5 touches valides cumulées, vérifié après chaque saisie.
    // Appareil de piste maître et en ligne (#1829) : la tablette ne fait que corriger par
    // retrait ; un ajout est refusé et l'état de l'arène renvoyé à la tablette.
    const teamDeviceLocked = (arenaId: string, action: string): boolean => {
      if (!isCyranoMasterOnline(ctx.teamArenaState.get(arenaId))) return false;
      socket.emit('team_arena_state', ctx.getPublicTeamArenaState(arenaId));
      logger.info(
        LogCategory.NETWORK,
        `Équipes ${arenaId} : « ${action} » refusé, l'appareil de piste fait foi`
      );
      return true;
    };

    // Touche (simple ou zone 1/3/5) ; -1 = retrait d'une touche (correction, toujours permis).
    socket.on('team_touch', (data: { arenaId: string; side: 'A' | 'B'; points: number }) => {
      if (!ctx.checkSocketArenaAuth(socket, data?.arenaId)) return;
      if (data.side !== 'A' && data.side !== 'B') return;
      if (![1, 3, 5, -1].includes(data.points)) return;
      const state = ctx.teamArenaState.get(data.arenaId);
      if (!state) return;
      if (!state.isLaserPoints && data.points > 1) return;
      const bout = state.bouts[state.currentBoutIndex];
      if (!bout || bout.status === 'finished') return;
      if (data.points > 0 && teamDeviceLocked(data.arenaId, 'team_touch')) return;
      if (data.side === 'A') state.liveScoreA = Math.max(0, state.liveScoreA + data.points);
      else state.liveScoreB = Math.max(0, state.liveScoreB + data.points);
      broadcastTeamArena(ctx, data.arenaId);
    });

    // Réinitialise l'assaut en cours (score et chrono), sans le terminer.
    socket.on('team_reset_bout', (data: { arenaId: string }) => {
      if (!ctx.checkSocketArenaAuth(socket, data?.arenaId)) return;
      const state = ctx.teamArenaState.get(data.arenaId);
      if (!state) return;
      if (teamDeviceLocked(data.arenaId, 'team_reset_bout')) return;
      state.liveScoreA = 0;
      state.liveScoreB = 0;
      state.elapsedAccumulatedSec = 0;
      state.timerStartedAt = null;
      broadcastTeamArena(ctx, data.arenaId);
    });

    socket.on('team_timer_start', (data: { arenaId: string }) => {
      if (!ctx.checkSocketArenaAuth(socket, data?.arenaId)) return;
      const state = ctx.teamArenaState.get(data.arenaId);
      if (!state || state.timerStartedAt !== null) return;
      state.timerStartedAt = Date.now();
      broadcastTeamArena(ctx, data.arenaId);
    });

    socket.on('team_timer_pause', (data: { arenaId: string }) => {
      if (!ctx.checkSocketArenaAuth(socket, data?.arenaId)) return;
      const state = ctx.teamArenaState.get(data.arenaId);
      if (!state || state.timerStartedAt === null) return;
      state.elapsedAccumulatedSec = teamArenaElapsedSec(state);
      state.timerStartedAt = null;
      broadcastTeamArena(ctx, data.arenaId);
    });

    // Termine l'assaut en cours par recordRelayScore (docs/adr/0024, lot E4), avance au
    // suivant s'il en reste. Refus du moteur : rien d'écrit, motif rendu à la tablette.
    // `winner` : priorité tirée à égalité au dernier relais (t.41.5, #2191).
    socket.on('team_advance_bout', (data: { arenaId: string; winner?: 'A' | 'B' }) => {
      if (!ctx.checkSocketArenaAuth(socket, data?.arenaId)) return;
      if (teamDeviceLocked(data.arenaId, 'team_advance_bout')) return;
      const winner = data.winner === 'A' || data.winner === 'B' ? data.winner : undefined;
      const outcome = advanceTeamBout(ctx, data.arenaId, 'tablet', { winner });
      if (!outcome.ok) socket.emit('team_arena_error', teamRefusal(outcome));
    });

    // Carton d'équipe « E » (arène Sabre Laser) par giveTeamCard (docs/adr/0028, lot C3) :
    // équipe de la rencontre vérifiée par le moteur, noir toujours accepté (#2186 :
    // `blackCardEnabled` ne fait que masquer le bouton). Refus : motif rendu à la tablette.
    socket.on(
      'team_card',
      (data: { arenaId: string; teamId: string; type: 'white' | 'yellow' | 'red' | 'black' }) => {
        if (!ctx.checkSocketArenaAuth(socket, data?.arenaId)) return;
        if (typeof data.teamId !== 'string') return;
        if (!['white', 'yellow', 'red', 'black'].includes(data.type)) return;
        if (!ctx.teamArenaState.get(data.arenaId)) return;
        if (teamDeviceLocked(data.arenaId, 'team_card')) return;
        const outcome = giveTeamArenaCard(ctx, data.arenaId, data.teamId, data.type, 'tablet');
        if (!outcome.ok) socket.emit('team_arena_error', cardRefusal(outcome));
      }
    );

    // Carton individuel du tireur en piste (relais) par giveRelayCard avec le motif : escalade
    // sur la rencontre par le moteur ; noir → tireur retiré et, en escrime olympique, équipe
    // exclue (o.99.7.b) dans la même transaction. Pas d'effet sur le score (ADR-0028 § 3).
    socket.on(
      'team_fencer_card',
      (data: { arenaId: string; side: 'A' | 'B'; reason: CardReason }) => {
        if (!ctx.checkSocketArenaAuth(socket, data?.arenaId)) return;
        if (data.side !== 'A' && data.side !== 'B') return;
        if (typeof data.reason !== 'string') return;
        if (!ctx.teamArenaState.get(data.arenaId)) return;
        if (teamDeviceLocked(data.arenaId, 'team_fencer_card')) return;
        const outcome = giveTeamArenaRelayCard(
          ctx,
          data.arenaId,
          data.side,
          { reason: data.reason },
          'tablet'
        );
        if (!outcome.ok) socket.emit('team_arena_error', cardRefusal(outcome));
      }
    );

    // Correction d'un carton par l'arbitre (docs/adr/0028 § 1, amendé)
    socket.on('team_card_cancel', (data: { arenaId: string; target: TeamCardTarget }) => {
      if (!ctx.checkSocketArenaAuth(socket, data?.arenaId)) return;
      const t = data.target;
      const valid =
        (t?.kind === 'team' && typeof t.teamId === 'string') ||
        (t?.kind === 'fencer' && (t.side === 'A' || t.side === 'B')) ||
        t?.kind === 'passivity';
      if (!valid || teamDeviceLocked(data.arenaId, 'team_card_cancel')) return;
      const outcome = cancelTeamArenaCard(ctx, data.arenaId, t);
      if (outcome && !outcome.ok) socket.emit('team_arena_error', cardRefusal(outcome));
    });

    // Carton P (non-combativité, t.124) aux deux équipes par givePassivityCard (#2227) : relais
    // FIE seulement (le moteur refuse le Sabre Laser). Noir P : il décide la rencontre, la
    // tablette le fait confirmer (essai à blanc du moteur, puis `confirmBlack`).
    socket.on('team_passivity_card', (data: { arenaId: string; confirmBlack?: boolean }) => {
      if (!ctx.checkSocketArenaAuth(socket, data?.arenaId)) return;
      if (!ctx.teamArenaState.get(data.arenaId)) return;
      if (teamDeviceLocked(data.arenaId, 'team_passivity_card')) return;
      if (data.confirmBlack !== true) {
        const preview = giveTeamArenaPassivityCard(ctx, data.arenaId, 'tablet', { dryRun: true });
        if (!preview.ok) return void socket.emit('team_arena_error', cardRefusal(preview));
        if (preview.out.card.type === 'black') {
          return void socket.emit('team_passivity_black', {
            winnerTeamId: preview.out.winnerTeamId,
          });
        }
      }
      const outcome = giveTeamArenaPassivityCard(ctx, data.arenaId, 'tablet');
      if (!outcome.ok) socket.emit('team_arena_error', cardRefusal(outcome));
    });

    // Niveau de batterie remonté par les tablettes arbitre
    socket.on('client:battery', (data: { level: number; charging: boolean }) => {
      if (!data || typeof data.level !== 'number') return;
      const client = ctx.connectedClients.get(socket.id);
      if (!client) return;
      client.battery = {
        level: Math.max(0, Math.min(1, data.level)),
        charging: !!data.charging,
        updatedAt: new Date().toISOString(),
      };
      ctx.broadcastClientList();
    });

    socket.on('disconnect', () => {
      logger.info(LogCategory.NETWORK, 'Client disconnected:', socket.id);
      const gone = ctx.connectedClients.get(socket.id);
      // Perte de connexion d'une tablette arbitre : suivi dans l'onglet Organisation (#1817)
      if (gone?.clientType === 'referee' && gone.arenaId) {
        // Seulement en plein match : fermer la tablette entre deux matchs n'est pas une perte
        const arena = ctx.getArena(gone.arenaId);
        if (arena?.status === 'in_progress')
          recordRemoteEvent(ctx, {
            type: 'disconnect',
            arenaId: gone.arenaId,
            matchId: arena.currentMatch?.id ?? null,
            refereeId: arena.currentMatch?.referee?.id ?? null,
            detail: null,
          });
      }
      ctx.connectedClients.delete(socket.id);
      ctx.broadcastClientList();
      ctx.handleDisconnect(socket);
    });
  });
}

/** Champs et méthodes du serveur exposés à ce contexte via liveContext (#1896) */
export const SOCKET_HANDLERS_CONTEXT_KEYS = {
  state: [
    'MAX_SOCKETS_PER_IP',
    'SOCKET_EVENTS_PER_SEC',
    'SOCKET_EVENT_BURST',
    'announced',
    'arenaCards',
    'arenaEventBuffer',
    'arenaRefereeSelected',
    'arenaScreenThemes',
    'arenaThemeOverrides',
    'connectedClients',
    'cyranoTeamHook',
    'db',
    'io',
    'isTrainingMode',
    'kioskThemeVariables',
    'screenLabels',
    'clients',
    'session',
    'sessionBlackCardEnabled',
    'sessionCardAnnounce',
    'sessionCardCorrection',
    'sessionMultiAccess',
    'sessionPoolTimerSeconds',
    'sessionRefereeFeatureEnabled',
    'sessionRestSeconds',
    'sessionShowPhotos',
    'sessionTableTimerSeconds',
    'sessionTheme',
    'socketsPerIp',
    'teamArenaState',
    'trainingCustomRules',
    // Règles du match (arenaRules.ts, #2214)
    'sessionMatches',
    'sessionWeapon',
    'sessionPoolMaxScore',
    'sessionTableMaxScore',
    'sessionCategory',
  ],
  methods: [
    'broadcastClientList',
    'buildDashboardSnapshot',
    'checkArenaAuth',
    'checkSocketArenaAuth',
    'getArena',
    'getPublicTeamArenaState',
    'getSessionReferees',
    'handleArenaControl',
    'handleDisconnect',
    'peekNextMatch',
    'logDiag',
    'teamArenaElapsedSec',
  ],
} as const;
