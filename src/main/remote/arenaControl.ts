/**
 * BPM - Escrime - Actions arbitre (événement arena_control) (#1240)
 * Extrait de RemoteScoreServer : l'état reste dans le serveur, exposé par accesseurs (contexte).
 * Licensed under GPL-3.0
 */
import { scoreRefusal } from './scoreCommand';
import type { Socket } from 'socket.io';
import { ArenaMatch } from '../../shared/types/remote';
import { sanitizeAnnouncement } from './announcement';
import type { RemoteScoreServer } from '../remoteScoreServer';
import { getSharedMainWindow } from '../mainWindowRef';
import { recordRemoteEvent } from './remoteEvents';
import { changesCards, lockedScore, isCyranoMasterOnline, isDeviceSocket } from './cyranoLock';
import { cancelStripDtCall, notifyScreen, raiseStripDtCall } from './remoteActivity';
import { proposeAbandonToDT } from './matchFinish';
import { toArenaReferee } from './types';
import { assignMatchRefereeByCommand } from './scoreCommand';
import { isArenaBusy, siblingArenas } from './arenaSlots';
import { takeFromQueue } from './matchQueue';
import {
  cancelLastArenaCard,
  giveArenaCard,
  matchFaultHistory,
  recordDeviceMatchCards,
} from './arenaCards';
import type { CardReason } from '../../shared/types';
import { MATCH_CARD_TYPES, type MatchCardType } from '../../shared/domain/penalties/matchCards';
import { isInterruptionMotive } from '../../shared/domain/arena/interruption';
import { nextSalveCount, salveAllowed } from '../../shared/domain/arena/salves';

type S = RemoteScoreServer;

/** État et services du serveur utilisés par ce module (accesseurs : valeurs toujours à jour). */
export interface ArenaControlContext {
  readonly SCORE_UPDATE_DEBOUNCE_MS: S['SCORE_UPDATE_DEBOUNCE_MS'];
  readonly arenas: S['arenas'];
  readonly arenaCards: S['arenaCards'];
  readonly arenaEventTimes: S['arenaEventTimes'];
  readonly arenaExits: S['arenaExits'];
  readonly arenaMatchQueue: S['arenaMatchQueue'];
  readonly arenaOvertimeType: S['arenaOvertimeType'];
  readonly arenaRefereeSelected: S['arenaRefereeSelected'];
  readonly arenaSuddenDeath: S['arenaSuddenDeath'];
  readonly arenaTouches: S['arenaTouches'];
  readonly arenaWaitingOvertime: S['arenaWaitingOvertime'];
  readonly assignMatchToArena: S['assignMatchToArena'];
  readonly broadcastArenaUpdate: S['broadcastArenaUpdate'];
  readonly persistArenaState: S['persistArenaState'];
  readonly db: S['db'];
  readonly finishArenaMatch: S['finishArenaMatch'];
  readonly getArena: S['getArena'];
  readonly io: S['io'];
  readonly sessionMatchScores: S['sessionMatchScores'];
  readonly isTrainingMode: S['isTrainingMode'];
  readonly loadNextMatch: S['loadNextMatch'];
  readonly pauseArenaMatch: S['pauseArenaMatch'];
  readonly recallPrev: S['recallPrev'];
  readonly resolveReferee: S['resolveReferee'];
  readonly scoreUpdateDebounce: S['scoreUpdateDebounce'];
  readonly logDiag: S['logDiag'];
  readonly session: S['session'];
  readonly sessionCardAnnounce: S['sessionCardAnnounce'];
  readonly sessionCardCorrection: S['sessionCardCorrection'];
  readonly sessionMatches: S['sessionMatches'];
  readonly stampArenaEvents: S['stampArenaEvents'];
  readonly startArenaMatch: S['startArenaMatch'];
  readonly trainingCustomRules: S['trainingCustomRules'];
  readonly updateArenaScore: S['updateArenaScore'];
}

/** Persistance du chrono en marche : au plus une écriture par arène toutes les 15 s (#1829) */
const CLOCK_PERSIST_MS = 15_000;
const clockPersistedAt = new Map<string, number>();

/** Inverse ou rétablit les couleurs rouge/vert d'une piste et diffuse aux écrans (#2908). */
export function setArenaSwapped(ctx: ArenaControlContext, arenaId: string, swapped: boolean): void {
  const fullId = arenaId.startsWith('arena') ? arenaId : `arena${arenaId}`;
  const arena = ctx.arenas.get(fullId);
  if (!arena) throw new Error(`Arène ${arenaId} introuvable`);
  arena.swapped = swapped;
  const cards = ctx.arenaCards.get(fullId) || { cardsA: [], cardsB: [] };
  ctx.broadcastArenaUpdate(fullId, {
    arenaId: fullId,
    match: arena.currentMatch,
    scoreA: arena.currentMatch?.scoreA,
    scoreB: arena.currentMatch?.scoreB,
    cardsA: cards.cardsA,
    cardsB: cards.cardsB,
    suddenDeath: ctx.arenaSuddenDeath.get(fullId) ?? false,
    status: arena.status,
  });
}

export function handleArenaControl(
  ctx: ArenaControlContext,
  socket: Socket,
  data: {
    arenaId: string;
    action: string;
    match?: ArenaMatch;
    scoreA?: number;
    scoreB?: number;
    time?: number;
    timerStatus?: 'running' | 'paused' | 'reset';
    /** Inversion explicite rouge/vert (tablette d'arbitre, #2908) ; absent = bascule */
    swapped?: boolean;
    /** Minute de repos sur l'appareil de piste (#1829) */
    resting?: boolean;
    fencer?: 'A' | 'B';
    cardType?: 'white' | 'yellow' | 'red';
    /** `card_cancel` : annuler la paire de cartons P */
    passivity?: boolean;
    /** Carton donné (action `card_given`, docs/adr/0104) */
    side?: 'A' | 'B';
    reason?: string;
    type?: string;
    commandId?: string;
    /** Zones d'une salve, dans l'ordre de saisie (action `salve`) */
    zones?: string[];
    cardsA?: string[];
    cardsB?: string[];
    touchesA?: string[];
    touchesB?: string[];
    corpsA?: string[]; // zones du corps (ADR-0055)
    corpsB?: string[];
    suddenDeath?: boolean;
    winner?: 'A' | 'B';
    priority?: boolean;
    winnerId?: string;
    overtimeType?: string | null;
    isVoluntary?: boolean;
    /** Incident de la tablette (#2501) : `medical` | `material` | `other` | `abandon:A` | `abandon:B` */
    incident?: string;
    matchId?: string;
    refereeId?: string;
    fightSeconds?: number;
    announcement?: {
      fencer: 'A' | 'B';
      fencerName: string;
      cardType: string;
      isRevalorisation: boolean;
      fromCard: string | null;
      toCard: string | null;
    };
  }
): void {
  const arena = ctx.getArena(data.arenaId);
  if (!arena) {
    socket.emit('error', { message: 'Arène non trouvée' });
    return;
  }
  // Repos de l'appareil de piste : porté par l'arène, diffusé à chaque mise à jour (#1829)
  if (typeof data.resting === 'boolean') arena.resting = data.resting;

  // Appareil de piste Cyrano (pseudo-socket `cyrano:<piste>`, #1720) : tablettes en miroir
  const source = isDeviceSocket(socket.id) ? { source: 'device' as const } : {};
  // Appareil maître et en ligne : la tablette ne peut pas ajouter de carton, seulement en retirer (#1829)
  const cardLock = !('source' in source) && isCyranoMasterOnline(arena);

  switch (data.action) {
    case 'select_match':
      // Sélection d'un match par l'arbitre (depuis sa tablette)
      if (data.match) {
        const m = data.match;
        ctx.logDiag(
          `[select_match] arena=${data.arenaId} matchId=${m.id} isTableau=${m.isTableau}`
        );
        // Restaurer isTableau depuis sessionMatches car la tablette ne le transmet pas
        const sessionMatch = ctx.sessionMatches.find(sm => sm.id === m.id);
        // Appareil maître en ligne : rouvrir sur la tablette le match en cours de l'appareil ne
        // touche ni au score ni aux cartons, qui viennent de l'appareil (#1999)
        const current = arena.currentMatch;
        const keepDeviceState =
          cardLock &&
          !!current &&
          current.id === m.id &&
          (arena.status === 'in_progress' || !!current.startTime);
        if (keepDeviceState && current) {
          ctx.logDiag(`[select_match] arena=${data.arenaId} état de l'appareil maître conservé`);
          ctx.arenaRefereeSelected.set(data.arenaId, true);
          // La tablette se cale sur l'état de l'arène, comme pour une mise à jour de l'appareil
          const held = ctx.arenaCards.get(data.arenaId) || { cardsA: [], cardsB: [] };
          socket.emit(`arena:${data.arenaId}:update`, {
            arenaId: data.arenaId,
            match: current,
            scoreA: current.scoreA,
            scoreB: current.scoreB,
            cardsA: held.cardsA,
            cardsB: held.cardsB,
            status: arena.status,
            cyrano: arena.cyrano ?? null,
            source: 'device',
          });
          break;
        }
        const replaced = arena.currentMatch;
        ctx.assignMatchToArena(
          data.arenaId,
          {
            ...m,
            // Tireurs repris de la session : la tablette reçoit des noms abrégés quand le
            // masquage RGPD est actif, ils ne doivent pas remplacer les vrais (#1882)
            ...(sessionMatch?.fencerA ? { fencerA: sessionMatch.fencerA } : {}),
            ...(sessionMatch?.fencerB ? { fencerB: sessionMatch.fencerB } : {}),
            ...(sessionMatch?.referee ? { referee: toArenaReferee(sessionMatch.referee) } : {}),
            isTableau: m.isTableau ?? sessionMatch?.isTableau ?? false,
            scoreA:
              typeof (m.scoreA as unknown) === 'object'
                ? ((m.scoreA as unknown as { value?: number })?.value ?? 0)
                : (m.scoreA ?? 0),
            scoreB:
              typeof (m.scoreB as unknown) === 'object'
                ? ((m.scoreB as unknown as { value?: number })?.value ?? 0)
                : (m.scoreB ?? 0),
          },
          true
        );
        takeFromQueue(ctx.arenaMatchQueue, data.arenaId, m.id, replaced);
        ctx.arenaCards.set(data.arenaId, { cardsA: [], cardsB: [] });
        ctx.arenaTouches.set(data.arenaId, { touchesA: [], touchesB: [] });
        ctx.arenaExits.set(data.arenaId, []);
        ctx.arenaEventTimes.delete(data.arenaId);
        // Même match seulement préchargé sur une autre sous-piste de la piste : elle passe au
        // suivant, l'écran et l'appareil de la piste n'affichent pas un match arbitré ailleurs (#2300)
        for (const sib of siblingArenas(ctx.arenas, data.arenaId)) {
          if (sib.currentMatch?.id === m.id && !isArenaBusy(sib, ctx.arenaRefereeSelected)) {
            ctx.loadNextMatch(sib.id);
          }
        }
      }
      break;
    case 'release_match':
      // Retour à la liste sans avoir lancé le chrono : match de nouveau proposé
      // aux autres tablettes de la piste (rapières, #1118)
      if (arena.status !== 'in_progress' && !arena.currentMatch?.startTime) {
        ctx.arenaRefereeSelected.set(data.arenaId, false);
      }
      break;
    case 'start':
      ctx.startArenaMatch(data.arenaId);
      break;
    case 'pause':
      ctx.pauseArenaMatch(data.arenaId);
      break;
    case 'finish':
      ctx.logDiag(`[socket finish] arena=${data.arenaId}`);
      ctx.arenaSuddenDeath.set(data.arenaId, false);
      ctx.arenaOvertimeType.set(data.arenaId, null);
      ctx.arenaWaitingOvertime.set(data.arenaId, false);
      if (
        arena.currentMatch &&
        typeof data.fightSeconds === 'number' &&
        data.fightSeconds > 0 &&
        data.fightSeconds < 6 * 3600
      )
        arena.currentMatch.fightSeconds = Math.round(data.fightSeconds);
      {
        // Refus du moteur (#2151) : rien d'écrit, match en cours, événements gardés, refus rendu
        const refusal = ctx.finishArenaMatch(data.arenaId);
        if (refusal) {
          socket.emit('error', { message: refusal.message, ...scoreRefusal(refusal) });
          break;
        }
      }
      ctx.arenaCards.set(data.arenaId, { cardsA: [], cardsB: [] });
      ctx.arenaTouches.set(data.arenaId, { touchesA: [], touchesB: [] });
      ctx.arenaExits.set(data.arenaId, []);
      ctx.arenaEventTimes.delete(data.arenaId);
      break;
    case 'waiting_overtime':
      ctx.arenaWaitingOvertime.set(data.arenaId, true);
      ctx.broadcastArenaUpdate(data.arenaId, {
        arenaId: data.arenaId,
        match: arena.currentMatch,
        // Minute prioritaire (#1442) : chrono déjà remis à 1:00, prêt à lancer
        time: typeof data.time === 'number' && data.time >= 0 && data.time <= 600 ? data.time : 0,
        timerStatus: 'paused',
        suddenDeath: false,
        overtimeType: null,
        waitingOvertime: true,
        status: arena.status,
      });
      break;
    case 'coin_flip':
      if (data.winner === 'A' || data.winner === 'B') {
        // Minute prioritaire : l'id du tireur prime sur le côté A/B (même source que la tablette arbitre)
        if (data.priority === true && typeof data.winnerId === 'string') {
          const cm = arena.currentMatch;
          if (cm?.fencerA?.id === data.winnerId) data.winner = 'A';
          else if (cm?.fencerB?.id === data.winnerId) data.winner = 'B';
        }
        // Minute prioritaire (#1442) : le tireur tiré gagne si l'égalité persiste à la fin
        const matchId = arena.currentMatch?.id;
        if (matchId) {
          const prev = ctx.sessionMatchScores.get(matchId);
          const side = (s: 'A' | 'B', old: unknown) => ({
            value: 0,
            isAbstention: false,
            isExclusion: false,
            isForfait: false,
            ...((old as object) ?? {}),
            isVictory: data.winner === s,
            isPriority: data.winner === s,
          });
          ctx.sessionMatchScores.set(matchId, {
            ...(prev ?? {}),
            scoreA: side('A', prev?.scoreA),
            scoreB: side('B', prev?.scoreB),
            status: prev?.status ?? 'in_progress',
          });
        }
        ctx.io.to(`arena:${data.arenaId}`).emit(`arena:${data.arenaId}:coin_flip`, {
          winner: data.winner,
          winnerId: data.winnerId,
          priority: data.priority === true, // tirage du prioritaire : animation cadre doré (#1442)
          fencerA: arena.currentMatch?.fencerA,
          fencerB: arena.currentMatch?.fencerB,
        });
      }
      break;
    case 'dt_call': {
      // Abandon / forfait (#2501) : circuit DT existant (#2000), sans résultat calculé ici
      if ((data.incident === 'abandon:A' || data.incident === 'abandon:B') && arena.currentMatch) {
        proposeAbandonToDT(
          ctx,
          data.arenaId,
          arena.currentMatch,
          data.incident === 'abandon:A' ? 'A' : 'B'
        );
        break;
      }
      // Interruption médicale, matérielle ou autre : motif journalisé, appel DT existant.
      // Matériel ou autre : motif transmis au DT, combat marqué interrompu (docs/adr/0105)
      const motive =
        data.incident === 'medical' || data.incident === 'material' || data.incident === 'other'
          ? data.incident
          : null;
      recordRemoteEvent(ctx, {
        type: 'dt_call',
        arenaId: data.arenaId,
        matchId: arena.currentMatch?.id ?? null,
        refereeId: arena.currentMatch?.referee?.id ?? null,
        detail: motive,
      });
      raiseStripDtCall(ctx.session?.competitionId, {
        arenaId: data.arenaId,
        arenaNumber: arena.number,
        matchNumber: null,
        reason: isInterruptionMotive(motive) ? motive : null,
        fencerId: null,
      });
      if (isInterruptionMotive(motive) && arena.currentMatch) {
        arena.interruption = { motive };
        arena.interruptionMatchId = arena.currentMatch.id;
        ctx.broadcastArenaUpdate(data.arenaId, {
          arenaId: data.arenaId,
          match: arena.currentMatch,
          status: arena.status,
        });
      }
      break;
    }
    case 'resume_incident':
      if (!arena.interruption) break;
      arena.interruption = null;
      ctx.broadcastArenaUpdate(data.arenaId, {
        arenaId: data.arenaId,
        match: arena.currentMatch,
        status: arena.status,
      });
      break;
    case 'dt_cancel':
      cancelStripDtCall(ctx.session?.competitionId, data.arenaId);
      break;
    case 'prev': {
      // Rappel du match précédent pour correction, fenêtre bornée (#1829). Le verdict (succès ou
      // motif du refus) revient à la tablette demandeuse, qui l'affiche (#2001)
      const verdict = ctx.recallPrev(data.arenaId);
      socket.emit(`arena:${data.arenaId}:prev_result`, verdict);
      break;
    }
    case 'next':
      ctx.loadNextMatch(data.arenaId);
      ctx.arenaCards.set(data.arenaId, { cardsA: [], cardsB: [] });
      ctx.arenaTouches.set(data.arenaId, { touchesA: [], touchesB: [] });
      ctx.arenaExits.set(data.arenaId, []);
      ctx.arenaEventTimes.delete(data.arenaId);
      ctx.arenaSuddenDeath.set(data.arenaId, false);
      ctx.arenaOvertimeType.set(data.arenaId, null);
      ctx.arenaWaitingOvertime.set(data.arenaId, false);
      break;
    case 'update_score': {
      const debounceKey = `${socket.id}:${data.arenaId}`;
      const lastUpdate = ctx.scoreUpdateDebounce.get(debounceKey) ?? 0;
      // Anti-rebond des tablettes (filtre temporel par socket+arène, distinct de shared debounce, #1898) ;
      // l'appareil n'envoie que des changements (PisteHub)
      // Zones du corps (ADR-0055) : jamais jetées par le filtre. La tablette envoie le score
      // (addScore) puis les zones dans la même milliseconde : le second message porte la zone.
      const carriesBody = data.corpsA !== undefined || data.corpsB !== undefined;
      if (
        !('source' in source) &&
        !carriesBody &&
        Date.now() - lastUpdate < ctx.SCORE_UPDATE_DEBOUNCE_MS
      )
        break;
      ctx.scoreUpdateDebounce.set(debounceKey, Date.now());
      // Supprimer la mort subite si désactivée en entraînement
      const effectiveSuddenDeath =
        ctx.isTrainingMode && ctx.trainingCustomRules?.disableSuddenDeath
          ? false
          : data.suddenDeath;
      if (effectiveSuddenDeath !== undefined) {
        ctx.arenaSuddenDeath.set(data.arenaId, effectiveSuddenDeath);
      }
      if (data.overtimeType !== undefined) {
        ctx.arenaOvertimeType.set(data.arenaId, data.overtimeType);
      }
      // Appareil maître en ligne : la tablette ne peut que retirer des points (#1829)
      if (cardLock && data.scoreA !== undefined && data.scoreB !== undefined) {
        data.scoreA = lockedScore(arena.currentMatch?.scoreA, data.scoreA);
        data.scoreB = lockedScore(arena.currentMatch?.scoreB, data.scoreB);
      }
      if (data.scoreA !== undefined && data.scoreB !== undefined) {
        ctx.updateArenaScore(
          data.arenaId,
          data.scoreA,
          data.scoreB,
          'source' in source ? 'device' : 'referee'
        );
      }
      // Carton ajouté depuis la tablette alors que l'appareil fait foi : cartons refusés, la
      // tablette est resynchronisée sur les cartons de l'arène (le reste de la mise à jour passe)
      if (cardLock) {
        const held = ctx.arenaCards.get(data.arenaId) || { cardsA: [], cardsB: [] };
        // Ni ajout ni retrait : l'appareil fait foi, et un carton enregistré ne s'annule que
        // par le Directoire technique (docs/adr/0104 § 1)
        if (changesCards(held.cardsA, data.cardsA) || changesCards(held.cardsB, data.cardsB)) {
          ctx.logDiag(`[Cyrano] arène ${data.arenaId} : cartons de la tablette refusés`);
          delete data.cardsA;
          delete data.cardsB;
          socket.emit(`arena:${data.arenaId}:update`, {
            arenaId: data.arenaId,
            match: arena.currentMatch,
            scoreA: arena.currentMatch?.scoreA,
            scoreB: arena.currentMatch?.scoreB,
            cardsA: held.cardsA,
            cardsB: held.cardsB,
            status: arena.status,
            cyrano: arena.cyrano ?? null,
            source: 'device',
          });
        }
      }
      // Mettre à jour aussi les cartons si fournis
      if (data.cardsA !== undefined || data.cardsB !== undefined) {
        const currentCards = ctx.arenaCards.get(data.arenaId) || { cardsA: [], cardsB: [] };
        if (data.cardsA !== undefined) currentCards.cardsA = data.cardsA;
        if (data.cardsB !== undefined) currentCards.cardsB = data.cardsB;
        ctx.arenaCards.set(data.arenaId, currentCards);
        // Appareil de piste : ses nouveaux cartons sont enregistrés (docs/adr/0104 § 7)
        if (
          'source' in source &&
          !ctx.isTrainingMode &&
          ctx.session?.competitionId &&
          arena.currentMatch
        ) {
          recordDeviceMatchCards(
            ctx.db,
            { competitionId: ctx.session.competitionId, matchId: arena.currentMatch.id },
            { A: data.cardsA, B: data.cardsB },
            arena.cyrano?.protocol
          );
        }
        // Mettre à jour les touches par zone si fournies
        const currentTouches = ctx.arenaTouches.get(data.arenaId) || {
          touchesA: [],
          touchesB: [],
        };
        if (data.touchesA !== undefined) currentTouches.touchesA = data.touchesA;
        if (data.touchesB !== undefined) currentTouches.touchesB = data.touchesB;
        // Zones du corps (ADR-0055) : recopiées sur le combat pour la tablette (sync)
        if (data.corpsA !== undefined) currentTouches.corpsA = data.corpsA;
        if (data.corpsB !== undefined) currentTouches.corpsB = data.corpsB;
        ctx.arenaTouches.set(data.arenaId, currentTouches);
        if (arena.currentMatch) {
          arena.currentMatch.corpsA = currentTouches.corpsA ?? [];
          arena.currentMatch.corpsB = currentTouches.corpsB ?? [];
        }
        ctx.stampArenaEvents(data.arenaId, 'cardsA', currentCards.cardsA.length);
        ctx.stampArenaEvents(data.arenaId, 'cardsB', currentCards.cardsB.length);
        ctx.stampArenaEvents(data.arenaId, 'touchesA', currentTouches.touchesA.length);
        ctx.stampArenaEvents(data.arenaId, 'touchesB', currentTouches.touchesB.length);

        ctx.broadcastArenaUpdate(data.arenaId, {
          arenaId: data.arenaId,
          match: arena.currentMatch,
          scoreA: data.scoreA ?? arena.currentMatch?.scoreA,
          scoreB: data.scoreB ?? arena.currentMatch?.scoreB,
          cardsA: currentCards.cardsA,
          cardsB: currentCards.cardsB,
          touchesA: currentTouches.touchesA,
          touchesB: currentTouches.touchesB,
          corpsA: currentTouches.corpsA ?? [],
          corpsB: currentTouches.corpsB ?? [],
          suddenDeath: ctx.arenaSuddenDeath.get(data.arenaId) ?? false,
          overtimeType: ctx.arenaOvertimeType.get(data.arenaId) ?? null,
          waitingOvertime: ctx.arenaWaitingOvertime.get(data.arenaId) ?? false,
          status: arena.status,
          ...source,
        });
      }
      break;
    }
    case 'card_given': {
      // Carton d'un match individuel, enregistré au moment du carton (docs/adr/0104 § 7)
      const competitionId = ctx.session?.competitionId;
      const matchId = arena.currentMatch?.id;
      if (ctx.isTrainingMode || !competitionId || !matchId) break;
      if (cardLock) {
        ctx.logDiag(`[Cyrano] arène ${data.arenaId} : carton de la tablette refusé`);
        break;
      }
      if (data.side !== 'A' && data.side !== 'B') break;
      const given =
        typeof data.reason === 'string'
          ? { reason: data.reason as CardReason }
          : MATCH_CARD_TYPES.includes(data.type as MatchCardType)
            ? { type: data.type as MatchCardType }
            : null;
      // Noir : écrit avec le score de fin de match
      if (!given || data.type === 'black') break;
      giveArenaCard(ctx.db, { competitionId, matchId }, data.side, given, {
        commandId: typeof data.commandId === 'string' ? data.commandId : undefined,
      });
      break;
    }
    case 'card_cancel': {
      // Correction par l'arbitre (docs/adr/0104 § 8) : réponse à la tablette, qui ajuste ensuite
      const competitionId = ctx.session?.competitionId;
      const matchId = arena.currentMatch?.id;
      if (ctx.isTrainingMode || !competitionId || !matchId) break;
      if (data.side !== 'A' && data.side !== 'B') break;
      const passivity = data.passivity === true;
      const allowed = ctx.sessionCardCorrection && !cardLock && arena.status !== 'finished';
      socket.emit(`arena:${data.arenaId}:card_cancelled`, {
        matchId,
        side: data.side,
        passivity,
        card: allowed
          ? cancelLastArenaCard(ctx.db, { competitionId, matchId }, data.side, passivity)
          : null,
      });
      break;
    }
    case 'card_history': {
      const competitionId = ctx.session?.competitionId;
      const matchId = (data as { matchId?: unknown }).matchId;
      if (!competitionId || typeof matchId !== 'string') break;
      socket.emit(`arena:${data.arenaId}:card_history`, {
        matchId,
        ...matchFaultHistory(ctx.db, { competitionId, matchId }),
      });
      break;
    }
    case 'add_card':
      // Gestion des cartons (refusée quand l'appareil maître fait foi, #1829)
      if (cardLock) {
        ctx.logDiag(`[Cyrano] arène ${data.arenaId} : add_card de la tablette refusé`);
        break;
      }
      if (data.fencer && data.cardType) {
        const currentCards = ctx.arenaCards.get(data.arenaId) || { cardsA: [], cardsB: [] };
        const targetCards = data.fencer === 'A' ? currentCards.cardsA : currentCards.cardsB;
        targetCards.push(data.cardType);
        ctx.arenaCards.set(data.arenaId, currentCards);
        ctx.stampArenaEvents(
          data.arenaId,
          data.fencer === 'A' ? 'cardsA' : 'cardsB',
          targetCards.length
        );
        ctx.broadcastArenaUpdate(data.arenaId, {
          arenaId: data.arenaId,
          match: arena.currentMatch,
          scoreA: arena.currentMatch?.scoreA,
          scoreB: arena.currentMatch?.scoreB,
          cardsA: currentCards.cardsA,
          cardsB: currentCards.cardsB,
          status: arena.status,
        });
      }
      break;
    case 'salve': {
      // Salve (Sabre Laser, entraînement et Mode Club) : compteur du combat, persisté avec le match
      // Règle : shared/domain/arena/salves (docs/adr/0056) ; l'arme est vérifiée par la tablette
      const match = arena.currentMatch;
      const allowed = salveAllowed({
        trainingMode: ctx.isTrainingMode,
        hasMatch: !!match,
        matchStatus: match?.status,
      });
      if (!match || !allowed.ok) break;
      if (data.fencer !== 'A' && data.fencer !== 'B') break;
      if (data.fencer === 'A') match.salvesA = nextSalveCount(match.salvesA);
      else match.salvesB = nextSalveCount(match.salvesB);
      // Zones saisies (A/B/C, 8 au plus) : l'écran d'arène rejoue la même salve
      const zones = Array.isArray(data.zones)
        ? data.zones.filter((z): z is 'A' | 'B' | 'C' => z === 'A' || z === 'B' || z === 'C')
        : [];
      match.lastSalve = { fencer: data.fencer, zones: zones.slice(-8) };
      ctx.persistArenaState(data.arenaId);
      const cards = ctx.arenaCards.get(data.arenaId) || { cardsA: [], cardsB: [] };
      ctx.broadcastArenaUpdate(data.arenaId, {
        arenaId: data.arenaId,
        match,
        scoreA: match.scoreA,
        scoreB: match.scoreB,
        cardsA: cards.cardsA,
        cardsB: cards.cardsB,
        status: arena.status,
      });
      break;
    }
    case 'arena_exit':
      if (data.fencer) {
        const exits = ctx.arenaExits.get(data.arenaId) || [];
        exits.push({ fencer: data.fencer as 'A' | 'B', isVoluntary: !!data.isVoluntary });
        ctx.arenaExits.set(data.arenaId, exits);
        ctx.stampArenaEvents(data.arenaId, 'exits', exits.length);
      }
      break;
    case 'reset_scores':
      if (arena.currentMatch) {
        ctx.arenaSuddenDeath.set(data.arenaId, false);
        ctx.arenaOvertimeType.set(data.arenaId, null);
        ctx.arenaWaitingOvertime.set(data.arenaId, false);
        // Chrono mémorisé du match effacé avec les scores (#1829)
        if (arena.currentMatch.clockSeconds !== undefined) {
          delete arena.currentMatch.clockSeconds;
          ctx.persistArenaState(data.arenaId);
        }
        ctx.updateArenaScore(data.arenaId, 0, 0);
        ctx.arenaCards.set(data.arenaId, { cardsA: [], cardsB: [] });
        ctx.arenaTouches.set(data.arenaId, { touchesA: [], touchesB: [] });
        ctx.arenaExits.set(data.arenaId, []);
        ctx.arenaEventTimes.delete(data.arenaId);
        ctx.broadcastArenaUpdate(data.arenaId, {
          arenaId: data.arenaId,
          match: arena.currentMatch,
          scoreA: 0,
          scoreB: 0,
          cardsA: [],
          cardsB: [],
          suddenDeath: false,
          overtimeType: null,
          waitingOvertime: false,
          status: arena.status,
        });
      }
      break;
    case 'toggle_swap': {
      arena.swapped = typeof data.swapped === 'boolean' ? data.swapped : !(arena.swapped ?? false);
      const cards = ctx.arenaCards.get(data.arenaId) || { cardsA: [], cardsB: [] };
      ctx.broadcastArenaUpdate(data.arenaId, {
        arenaId: data.arenaId,
        match: arena.currentMatch,
        scoreA: arena.currentMatch?.scoreA,
        scoreB: arena.currentMatch?.scoreB,
        cardsA: cards.cardsA,
        cardsB: cards.cardsB,
        suddenDeath: ctx.arenaSuddenDeath.get(data.arenaId) ?? false,
        status: arena.status,
      });
      break;
    }
    case 'card_announcement': {
      const ann = sanitizeAnnouncement(data.announcement);
      if (ann) {
        ctx.io.to(`arena:${data.arenaId}`).emit(`arena:${data.arenaId}:card_announcement`, ann);
      }
      break;
    }
    case 'exit_announcement': {
      const ann = sanitizeAnnouncement(data.announcement);
      if (ann && ctx.sessionCardAnnounce) {
        ctx.io.to(`arena:${data.arenaId}`).emit(`arena:${data.arenaId}:exit_announcement`, ann);
      }
      break;
    }
    case 'update_timer':
    case 'pause_timer':
    case 'reset_timer': {
      const timerSuddenDeath =
        ctx.isTrainingMode && ctx.trainingCustomRules?.disableSuddenDeath
          ? false
          : data.suddenDeath;
      if (timerSuddenDeath !== undefined) {
        ctx.arenaSuddenDeath.set(data.arenaId, timerSuddenDeath);
      }
      if (data.overtimeType !== undefined) {
        ctx.arenaOvertimeType.set(data.arenaId, data.overtimeType);
      }
      // Clear waiting state when sudden death actually starts
      if (timerSuddenDeath) {
        ctx.arenaWaitingOvertime.set(data.arenaId, false);
      }
      // Reprise du chrono au redémarrage (#1829) : dernière valeur gardée avec le match,
      // persistée à la pause / remise à zéro et au plus toutes les 15 s en marche.
      // Minute de repos de l'appareil de piste (état P, `arena.resting`) : le décompte reçu est
      // celui du repos, il ne remplace pas le chrono du combat.
      if (
        arena.currentMatch &&
        typeof data.time === 'number' &&
        data.time >= 0 &&
        arena.resting !== true
      ) {
        arena.currentMatch.clockSeconds = data.time;
        const now = Date.now();
        const last = clockPersistedAt.get(data.arenaId) ?? 0;
        if (data.action !== 'update_timer' || now - last >= CLOCK_PERSIST_MS) {
          clockPersistedAt.set(data.arenaId, now);
          ctx.persistArenaState(data.arenaId);
        }
      }
      ctx.broadcastArenaUpdate(data.arenaId, {
        arenaId: data.arenaId,
        match: arena.currentMatch,
        time: data.time,
        timerStatus: data.timerStatus,
        suddenDeath: ctx.arenaSuddenDeath.get(data.arenaId) ?? false,
        overtimeType: ctx.arenaOvertimeType.get(data.arenaId) ?? null,
        waitingOvertime: ctx.arenaWaitingOvertime.get(data.arenaId) ?? false,
        status: arena.status,
        ...source,
      });
      break;
    }
    case 'change_referee': {
      if (!data.matchId || !data.refereeId || !arena.currentMatch) break;
      if (arena.currentMatch.id !== data.matchId) break;
      // Commande assignReferee sur le match (docs/adr/0014, #2151) : session et base par le
      // moteur ; refusée (arbitre ou match inconnu) : rien n'est changé
      if (
        !ctx.isTrainingMode &&
        !assignMatchRefereeByCommand(
          ctx.db,
          ctx.session?.competitionId,
          data.matchId,
          data.refereeId
        )
      )
        break;
      // Mettre à jour sessionMatches en mémoire
      const idx = ctx.sessionMatches.findIndex(m => m.id === data.matchId);
      if (idx >= 0)
        ctx.sessionMatches[idx] = { ...ctx.sessionMatches[idx], refereeId: data.refereeId };
      // Mettre à jour l'ArenaMatch courant
      const resolvedRef = ctx.resolveReferee(data.refereeId);
      arena.currentMatch = {
        ...arena.currentMatch,
        ...(resolvedRef ? { referee: resolvedRef } : {}),
      };
      // Application organisateur : sinon son état en mémoire réécrit l'ancien arbitre (#977)
      const mainWin = getSharedMainWindow();
      if (mainWin && !mainWin.isDestroyed?.()) {
        notifyScreen({
          kind: 'referee_changed',
          competitionId: ctx.session?.competitionId ?? null,
          matchId: data.matchId,
          refereeId: data.refereeId,
        });
      }
      ctx.broadcastArenaUpdate(data.arenaId, {
        arenaId: data.arenaId,
        match: arena.currentMatch,
        scoreA: arena.currentMatch.scoreA,
        scoreB: arena.currentMatch.scoreB,
        status: arena.status,
      });
      break;
    }
    default:
      socket.emit('error', { message: 'Action non reconnue' });
  }
}

/** Champs et méthodes du serveur exposés à ce contexte via liveContext (#1896) */
export const ARENA_CONTROL_CONTEXT_KEYS = {
  state: [
    'SCORE_UPDATE_DEBOUNCE_MS',
    'arenas',
    'arenaCards',
    'arenaMatchQueue',
    'arenaEventTimes',
    'arenaExits',
    'arenaOvertimeType',
    'arenaRefereeSelected',
    'arenaSuddenDeath',
    'arenaTouches',
    'arenaWaitingOvertime',
    'db',
    'io',
    'sessionMatchScores',
    'isTrainingMode',
    'scoreUpdateDebounce',
    'session',
    'sessionCardAnnounce',
    'sessionCardCorrection',
    'sessionMatches',
    'trainingCustomRules',
  ],
  methods: [
    'assignMatchToArena',
    'broadcastArenaUpdate',
    'persistArenaState',
    'finishArenaMatch',
    'getArena',
    'loadNextMatch',
    'pauseArenaMatch',
    'recallPrev',
    'resolveReferee',
    'logDiag',
    'stampArenaEvents',
    'startArenaMatch',
    'updateArenaScore',
  ],
} as const;
