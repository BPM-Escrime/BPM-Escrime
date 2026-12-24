/**
 * BPM - Escrime - Adaptateur WebSocket du contrat d'API (#1981 lot 3, docs/adr/0020)
 * Espace de noms Socket.IO `/api` du serveur distant : mêmes messages que l'IPC (api:invoke,
 * api:subscribe / api:unsubscribe, événements sur api:event), même enveloppe ApiEnvelope.
 * Sans compte (Vue DT) : lecture seule, limitée à l'épreuve du serveur, données filtrées par
 * l'analyseur Socket.IO du serveur (publicDto). Avec un compte du multi-poste (docs/adr/0029) :
 * droits du rôle (decideAccess) avant toute validation, journal au nom du compte ; servi par le
 * serveur du mode Client-Serveur (station/stationApi.ts), sans filtre publicDto.
 * Licensed under GPL-3.0
 */
import type { Namespace, Socket } from 'socket.io';
import { contract, type Permission } from '../../../shared/api/contract';
import { isStationOperation, operationPermissions } from '../../../shared/api/contractDef';
import { clientOperations } from '../../../shared/api/contractClient';
import { choreographyOperations } from '../../../shared/api/contractChoreography';
import { clubOperations } from '../../../shared/api/contractClub';
import {
  effectiveAccountV2,
  isStationAdmin,
  canSeeCompetition,
  visibleCompetitions,
  visibleClubWeapons,
  type ClubWeaponVisibility,
  type CompetitionVisibility,
  type StationAccountV2,
} from '../../../shared/domain/stations/accountsV2';
import {
  clubDecisionAccount,
  clubWeaponDenied,
  filterClubData,
} from '../../../shared/domain/stations/clubWeapons';
import { decideGrantAccess } from '../../../shared/domain/stations/roles';
import type { AuditEntry } from '../../../shared/domain/stations/audit';
import { isLeasedPermission } from '../../../shared/domain/stations/permissions';
import {
  ApiError,
  WS_API_EVENTS,
  WS_API_NAMESPACE,
  type ApiEnvelope,
} from '../../../shared/api/client';
import type { CommandContext } from '../commands/context';
import { invokeEnvelope } from './ipcAdapter';
import { isOperation, subscribe, toApiError } from './engine';

export { WS_API_EVENTS, WS_API_NAMESPACE };

/** Droits servis à un socket sans compte (Vue DT, docs/adr/0020) */
/**
 * Fonctions du poste refusées sur le réseau, même au rôle `admin` d'un poste en `--server`
 * (ADR-0060) : dossiers et chemins (ADR-0030), réglage du serveur du poste, poste client,
 * mise à jour automatique au démarrage (ADR-0077 : réglage de l'application installée sur ce poste).
 */
export const STATION_NETWORK_REFUSED: ReadonlySet<string> = new Set<string>([
  'setBackupDir',
  'resetBackupDir',
  'setCompetitionBackupDir',
  'resetCompetitionBackupDir',
  'getBackupDir',
  'getCompetitionBackupDir',
  'addAgentFolder',
  'removeAgentFolder',
  'listAgentFolders',
  'updateStationServerSettings',
  'getUpdateAutoOnStart',
  'setUpdateAutoOnStart',
  ...Object.keys(clientOperations),
]);

/** Fichiers de données du Mode Club : fonctions du poste (ADR-0021), jamais au compte du réseau */
export const CLUB_FILE_OPERATIONS: ReadonlySet<string> = new Set([
  'importClubPhotos',
  'getClubBackupFile',
  'importClubBackup',
  'importClubCompetition',
  'getClubCompetitionImportPreview',
  // Dossiers du poste (synchronisation, sauvegardes) : chemins et sélecteur, ADR-0060
  'getClubSyncStatus',
  'enableClubSync',
  'disableClubSync',
  'syncClubNow',
  'resolveClubSyncConflict',
  'listClubBackups',
  'createClubBackup',
  'restoreClubBackup',
]);

/** Lectures par identifiant d'entité (match, poule, tireur) dont l'entrée ne porte pas l'épreuve */
const ENTITY_READS: ReadonlySet<string> = new Set([
  'getMatchTimeline',
  'getPoolSignatures',
  'getFencerStats',
  'getFencerHistory',
  'getMatchCards',
  'getCardsByMatchIds',
  'getTableauSignatures',
  // Classement de la saison : épreuves versées, sans épreuve dans l'entrée
  'getSeasonRanking',
]);

/** Lecture des dossiers de l'agent : getResolvedSetting sur `agentFolders` (ADR-0060) */
const isAgentFolderRead = (name: string, input: unknown): boolean =>
  name === 'getResolvedSetting' &&
  !!input &&
  typeof input === 'object' &&
  (input as { key?: unknown }).key === 'agentFolders';

/** Opérations dont la sortie porte les réglages du poste, dossiers de l'agent compris */
const SETTINGS_OUTPUT_OPERATIONS: ReadonlySet<unknown> = new Set([
  'getStationSettings',
  'updateStationSettings',
]);

/** Champs de chemin retirés des sorties servies sur le réseau (ADR-0060) */
export function withoutNetworkPaths(name: unknown, envelope: ApiEnvelope): ApiEnvelope {
  if (!SETTINGS_OUTPUT_OPERATIONS.has(name) || !envelope.ok) return envelope;
  if (!envelope.data || typeof envelope.data !== 'object') return envelope;
  const { agentFolders: _folders, ...data } = envelope.data as Record<string, unknown>;
  return { ok: true, data };
}

/** Abonnements simultanés par socket sans compte (Vue DT : une page, borne mémoire) */
export const WS_MAX_SUBSCRIPTIONS = 20;

/**
 * Abonnements simultanés par socket d'un compte (borne mémoire). Ce socket porte tous ceux d'une
 * application : poste client (relais du processus principal) ou application web en `--server`.
 * L'écran d'une épreuve en ouvre une quinzaine à lui seul (#2727).
 */
export const WS_MAX_ACCOUNT_SUBSCRIPTIONS = 200;

/**
 * Qui appelle : la Vue DT (mot de passe de l'espace, sans compte), ou un compte du multi-poste
 * (docs/adr/0029), relu à chaque appel par `accountId`.
 */
export type WsPrincipal =
  | { kind: 'dtView' }
  | { kind: 'account'; accountId: string; sessionId: string }
  | { kind: 'jury'; competitionId: string; judgeId: string; sessionId: string };

/**
 * Opérations ouvertes à un juré connecté par code, sans compte (docs/adr/0098 § 4) : la feuille
 * d'un juge, rien d'autre. Toute autre opération du contrat : `permission_denied`.
 */
export const JURY_OPERATIONS: ReadonlySet<string> = new Set([
  'getArtisticSeat',
  'getArtisticState',
  'listArtisticProfiles',
  'getArtisticBallot',
  'submitArtisticBallot',
  'closeArtisticBallot',
  'reportArtisticPenalty',
  'correctArtisticPenaltyReport',
  'onCompetitionEvents',
  // Président du jury seulement : le moteur refuse les autres jurés (ADR-0098 § 4)
  'getArtisticDeliberation',
  'decideArtisticIncident',
]);

/**
 * Socket d'un juré connecté par code. Refus avant toute validation de l'entrée : opération hors
 * liste blanche, ou épreuve autre que celle du code (et celle du serveur). L'identité du juge
 * dans l'entrée est contrôlée ensuite par le moteur (artisticAccess, ADR-0097 § 2).
 */
export function wsJuryRefusal(
  name: unknown,
  input: unknown,
  served: string | undefined,
  principal: Extract<WsPrincipal, { kind: 'jury' }>
): ApiError | null {
  if (!isOperation(name)) return null;
  if (!JURY_OPERATIONS.has(name)) {
    return new ApiError('permission_denied', `« ${name} » n'est pas servi à un juré`);
  }
  const shape = (contract[name].input as { shape?: Record<string, unknown> }).shape;
  if (shape && 'competitionId' in shape) {
    const target =
      input && typeof input === 'object'
        ? (input as { competitionId?: unknown }).competitionId
        : '';
    if (!served || served !== principal.competitionId || target !== principal.competitionId) {
      return new ApiError('permission_denied', 'Épreuve non servie à ce code');
    }
  }
  return null;
}

export interface WsApiOptions {
  /** Épreuve du serveur distant (lue à chaque appel : session démarrée ou non) */
  competitionId: string | (() => string | undefined);
  /** Poignée de main : appelant reconnu, sinon null (refus `auth_required`) */
  authenticate: (handshake: Socket['handshake']) => WsPrincipal | null;
  /** Compte encore valide (rôle, épreuves désignées) ; null : supprimé, socket fermé */
  account?: (accountId: string) => StationAccountV2 | null;
  /** Contexte des écritures d'un compte : journal au nom du compte, écran du poste prévenu */
  accountContext?: (author: string, address?: string) => CommandContext;
  /** Juré connecté par code (docs/adr/0098) : contexte des écritures, au nom du juge seulement */
  juryContext?: (judgeId: string) => CommandContext;
  /** Code et session encore valides ; faux : refus, socket fermé */
  juryValid?: (principal: Extract<WsPrincipal, { kind: 'jury' }>) => boolean;
  /** Poste en `--server` (ADR-0060) : le rôle `admin` accède aux fonctions du poste */
  serverMode?: boolean;
  /** Journal de sécurité (ADR-0054 § 8) : refus permission_denied, scope_denied, lease_required */
  audit?: (entry: AuditEntry) => void;
}

/**
 * Socket sans compte. Refus avant toute validation de l'entrée : commande, droit non servi,
 * autre épreuve. Une opération absente du contrat est laissée au moteur (unknown_operation).
 */
export function wsRefusal(
  name: unknown,
  input: unknown,
  competitionId: string | undefined
): ApiError | null {
  if (!isOperation(name)) return null;
  const def = contract[name];
  if (def.kind === 'command' || !isWsReadOperation(def)) {
    return new ApiError('permission_denied', `« ${name} » n'est pas servi sur le réseau`);
  }
  // L'opération doit porter l'épreuve dans son schéma : sinon (ex. getMatchCards par matchId),
  // un competitionId ajouté à l'entrée ne prouverait rien
  const shape = (def.input as { shape?: Record<string, unknown> }).shape;
  const target =
    input && typeof input === 'object' ? (input as { competitionId?: unknown }).competitionId : '';
  if (!competitionId || !shape || !('competitionId' in shape) || target !== competitionId) {
    return new ApiError('permission_denied', 'Épreuve non servie par ce serveur');
  }
  return null;
}

/** Écriture du Club : le droit demandé, pas la forme (un export est une commande en lecture) */
const writesClub = (def: Parameters<typeof operationPermissions>[0]): boolean =>
  operationPermissions(def).includes('club:write');

/**
 * Socket d'un compte du multi-poste (docs/adr/0029). Refus avant toute validation de l'entrée :
 * fonction du poste (jamais sur le réseau, hors `club:*` et `--server`), puis droits du rôle et portée du compte
 * (decideAccess). Aucun bail ne se prend encore : l'orchestration est refusée (lease_required).
 */
export function wsAccountRefusal(
  name: unknown,
  input: unknown,
  account: StationAccountV2,
  sessionId: string,
  serverMode = false,
  /** Entrée pas encore lue (envoi HTTP, ADR-0110 § 4) : droit de l'opération seul, sans l'épreuve */
  withoutTarget = false
): ApiError | null {
  if (!isOperation(name)) return null;
  const def = contract[name];
  // Fonctions du poste : au seul rôle admin d'un poste en --server (ADR-0060), sauf les refus
  // constants (chemins, poste client, réglage du serveur du poste)
  // Mode Club : permissions de la journée, servies au compte qui les détient (ADR-0054 § 1)
  // (hors fichiers de données : photos, `.bpclub`, restent des fonctions du poste, ADR-0021)
  const clubOnly =
    (name in clubOperations || name in choreographyOperations) &&
    !CLUB_FILE_OPERATIONS.has(name) &&
    operationPermissions(def).every(p => p.startsWith('club:'));
  const stationOnly = isStationOperation(def) && !clubOnly;
  const allowedHere = serverMode && isStationAdmin(account);
  if (
    STATION_NETWORK_REFUSED.has(name) ||
    isAgentFolderRead(name, input) ||
    (stationOnly && !allowedHere)
  ) {
    return new ApiError('permission_denied', `« ${name} » n'est pas servi sur le réseau`);
  }
  // Épreuve visée lue dans l'entrée brute, seulement si le schéma la porte
  const shape = (def.input as { shape?: Record<string, unknown> }).shape;
  const raw =
    shape && 'competitionId' in shape && input && typeof input === 'object'
      ? (input as { competitionId?: unknown }).competitionId
      : undefined;
  // Lecture sans épreuve (liste, avis de toutes les épreuves, #2720) : portée station ou sans portée
  // d'épreuve : toutes les épreuves se lisent ; sinon filtré par `onlyVisible` (ADR-0029) ; une commande désigne toujours son épreuve
  const readAll = raw === undefined && def.kind !== 'command' && isWsReadOperation(def);
  if (shape && 'competitionId' in shape && typeof raw !== 'string' && !readAll && !withoutTarget) {
    return new ApiError('permission_denied', 'Épreuve non désignée');
  }
  // Épreuve hors des portées du compte : ni lue ni écrite (ADR-0029, amendée le 2026-12-15)
  if (typeof raw === 'string' && !canSeeCompetition(visibleCompetitions(account), raw)) {
    return new ApiError('scope_denied', `« ${name} » refusé pour ce compte`);
  }
  // Lectures par identifiant d'entité, sans épreuve dans l'entrée : l'épreuve n'est pas connue ici,
  // refusées à un compte dont la lecture est limitée à ses portées (ADR-0029, amendée le 2026-12-15)
  if (ENTITY_READS.has(name) && visibleCompetitions(account) !== 'all') {
    return new ApiError('scope_denied', `« ${name} » refusé pour ce compte`);
  }
  const target = typeof raw === 'string' ? { competitionId: raw } : undefined;
  const leased = operationPermissions(def).some(isLeasedPermission);
  // Portée d'arme : règle du domaine (clubWeapons) ; l'adaptateur n'en porte aucune
  const effective = effectiveAccountV2(account);
  if (clubOnly && clubWeaponDenied(account, effective, name, input, writesClub(def))) {
    return new ApiError('scope_denied', `« ${name} » refusé pour ce compte`);
  }
  const decision = decideGrantAccess(clubDecisionAccount(effective), {
    permissions: def.permissions,
    ...(target ? { target } : {}),
    stationId: sessionId,
    leased,
    lease: null,
  });
  if (decision.ok) return null;
  if (decision.code === 'lease_required') {
    return new ApiError('lease_required', 'Seul le poste serveur orchestre cette épreuve');
  }
  return new ApiError(decision.code, `« ${name} » refusé pour ce compte`);
}

/** Données du Club rendues à un compte limité à des armes (règle : domaine, ADR-0054 § 3) */
export function onlyClubWeapons(
  name: unknown,
  envelope: ApiEnvelope,
  visibility: ClubWeaponVisibility | undefined
): ApiEnvelope {
  if (typeof name !== 'string' || !visibility || !envelope.ok) return envelope;
  return { ...envelope, data: filterClubData(name, envelope.data, visibility) };
}

/** Opération de lecture servie sans compte ou à un compte (épreuves, cartons) */
export const WS_READ_PERMISSIONS: ReadonlySet<Permission> = new Set<Permission>([
  'competition:read',
  'cards:read',
]);
const isWsReadOperation = (def: Parameters<typeof operationPermissions>[0]): boolean =>
  operationPermissions(def).every(p => WS_READ_PERMISSIONS.has(p));

const fail = (e: unknown): ApiEnvelope<never> => ({ ok: false, error: toApiError(e).toJSON() });

/** Accusé de réception Socket.IO, s'il est fourni par le client */
type Ack = (envelope: ApiEnvelope) => void;
const ackOf = (v: unknown): Ack => (typeof v === 'function' ? (v as Ack) : () => undefined);

/** Liste des épreuves rendue à un compte : seulement celles de ses portées (ADR-0029) */
function onlyVisible(
  name: unknown,
  envelope: ApiEnvelope,
  visibility: CompetitionVisibility | undefined
): ApiEnvelope {
  if (
    (name !== 'listCompetitions' && name !== 'listCompetitionProgress') ||
    !visibility ||
    visibility === 'all' ||
    !envelope.ok
  ) {
    return envelope;
  }
  const data = envelope.data;
  if (!Array.isArray(data)) return envelope;
  return {
    ...envelope,
    data: data.filter(
      c =>
        !!c &&
        typeof c === 'object' &&
        canSeeCompetition(
          visibility,
          String(
            (c as { id?: unknown; competitionId?: unknown }).id ??
              (c as { competitionId?: unknown }).competitionId
          )
        )
    ),
  };
}

/** Résultat de la porte d'un compte : refus éventuel, contexte d'exécution, filtres de sortie */
export interface AccountGateResult {
  refusal: ApiError | null;
  ctx: CommandContext;
  close?: true;
  visibility?: CompetitionVisibility;
  clubWeapons?: ClubWeaponVisibility;
}

/** Une ligne au journal de sécurité : identifiants seulement, jamais l'entrée (ADR-0054 § 8) */
export function auditWsRefusal(
  opts: Pick<WsApiOptions, 'audit'>,
  code: string,
  account: string,
  session: string,
  name: unknown,
  input: unknown
): void {
  if (!opts.audit) return;
  if (code !== 'permission_denied' && code !== 'scope_denied' && code !== 'lease_required') {
    return;
  }
  const def = typeof name === 'string' && isOperation(name) ? contract[name] : null;
  const competition =
    input && typeof input === 'object'
      ? (input as { competitionId?: unknown }).competitionId
      : undefined;
  opts.audit({
    at: new Date().toISOString(),
    account,
    session,
    command: typeof name === 'string' ? name : 'unknown',
    permission: def ? (operationPermissions(def)[0] ?? 'unknown') : 'unknown',
    scope: typeof competition === 'string' ? `competition:${competition}` : 'station',
    decision: code,
  });
}

/**
 * Porte d'un compte, commune à Socket.IO et à l'envoi HTTP des gros fichiers (ADR-0110 § 5) :
 * compte relu, refus (droits, portée, bail) avec journal de sécurité, contexte au nom du compte,
 * visibilité pour les filtres de sortie. `withoutTarget` : entrée pas encore lue, droit de
 * l'opération seul.
 */
export function accountGate(
  opts: WsApiOptions,
  ctx: CommandContext,
  principal: Extract<WsPrincipal, { kind: 'account' }>,
  name: unknown,
  input: unknown,
  address: string | undefined,
  withoutTarget = false
): AccountGateResult {
  const account = opts.account?.(principal.accountId) ?? null;
  if (!account) {
    auditWsRefusal(opts, 'permission_denied', 'anonymous', principal.sessionId, name, input);
    // Refus rendu, puis socket fermé
    return {
      refusal: new ApiError('permission_denied', 'Session fermée'),
      ctx,
      close: true,
    };
  }
  const author = `${principal.accountId}@${principal.sessionId}`;
  const refusal = wsAccountRefusal(
    name,
    input,
    account,
    principal.sessionId,
    opts.serverMode,
    withoutTarget
  );
  if (refusal) {
    auditWsRefusal(opts, refusal.code, principal.accountId, principal.sessionId, name, input);
  }
  return {
    refusal,
    ctx: opts.accountContext?.(author, address) ?? {
      ...ctx,
      actor: { source: 'station', author },
    },
    visibility: visibleCompetitions(account),
    clubWeapons: visibleClubWeapons(account),
  };
}

/** Filtres de sortie d'un compte (chemins du poste, épreuves visibles, armes du Mode Club) */
export function accountOutput(
  name: unknown,
  envelope: ApiEnvelope,
  gate: Pick<AccountGateResult, 'visibility' | 'clubWeapons'>
): ApiEnvelope {
  return onlyClubWeapons(
    name,
    onlyVisible(name, withoutNetworkPaths(name, envelope), gate.visibility),
    gate.clubWeapons
  );
}

export function registerWsApi(nsp: Namespace, ctx: CommandContext, opts: WsApiOptions): void {
  const served = () =>
    typeof opts.competitionId === 'function' ? opts.competitionId() : opts.competitionId;
  nsp.use((socket, next) => {
    const principal = opts.authenticate(socket.handshake);
    if (!principal) return next(new Error('auth_required'));
    (socket.data as { principal?: WsPrincipal }).principal = principal;
    next();
  });

  nsp.on('connection', socket => {
    const principal = (socket.data as { principal: WsPrincipal }).principal;
    /**
     * Refus, contexte des écritures et emballage des sorties de l'appelant. Compte relu à
     * chaque appel : supprimé, le socket est fermé ; rôle ou épreuves changés, pris en compte.
     */
    const gate = (
      name: unknown,
      input: unknown
    ): {
      refusal: ApiError | null;
      ctx: CommandContext;
      close?: true;
      visibility?: CompetitionVisibility;
      clubWeapons?: ClubWeaponVisibility;
    } => {
      if (principal.kind === 'dtView') {
        return { refusal: wsRefusal(name, input, served()), ctx };
      }
      if (principal.kind === 'jury') {
        if (opts.juryValid && !opts.juryValid(principal)) {
          return {
            refusal: new ApiError('permission_denied', 'Session fermée'),
            ctx,
            close: true,
          };
        }
        // Sans contexte au nom du juge, le contexte du serveur vaudrait « poste local » : refus
        if (!opts.juryContext) {
          return { refusal: new ApiError('permission_denied', 'Juré non servi'), ctx };
        }
        return {
          refusal: wsJuryRefusal(name, input, served(), principal),
          ctx: opts.juryContext(principal.judgeId),
        };
      }
      return accountGate(opts, ctx, principal, name, input, socket.handshake.address);
    };

    const auditRefusal = (
      code: string,
      account: string,
      session: string,
      name: unknown,
      input: unknown
    ) => auditWsRefusal(opts, code, account, session, name, input);

    const subs = new Map<string, () => void>();
    const maxSubscriptions =
      principal.kind === 'account' ? WS_MAX_ACCOUNT_SUBSCRIPTIONS : WS_MAX_SUBSCRIPTIONS;
    const release = (id?: string) => {
      for (const [key, off] of subs) {
        if (id !== undefined && key !== id) continue;
        off();
        subs.delete(key);
      }
    };
    socket.on('disconnect', () => release());

    socket.on(WS_API_EVENTS.invoke, async (name: unknown, input: unknown, ack: unknown) => {
      const reply = ackOf(ack);
      const { refusal, ctx: callCtx, close, visibility, clubWeapons } = gate(name, input);
      if (refusal) {
        reply(fail(refusal));
        if (close) socket.disconnect(true);
        return;
      }
      try {
        reply(
          accountOutput(name, await invokeEnvelope(callCtx, name, input), {
            visibility,
            clubWeapons,
          })
        );
      } catch (e) {
        reply(fail(e));
      }
    });

    socket.on(
      WS_API_EVENTS.subscribe,
      (id: unknown, name: unknown, input: unknown, ack: unknown) => {
        const reply = ackOf(ack);
        try {
          if (typeof id !== 'string' || !id || id.length > 100) {
            throw new ApiError('invalid_input', 'Identifiant d’abonnement invalide');
          }
          const { refusal, ctx: callCtx, close, visibility } = gate(name, input);
          if (close) setImmediate(() => socket.disconnect(true));
          if (refusal) throw refusal;
          if (!subs.has(id) && subs.size >= maxSubscriptions) {
            throw new ApiError('invalid_input', 'Trop d’abonnements sur cette connexion');
          }
          const off = subscribe(callCtx, name, input, event => {
            // Avis d'une épreuve hors des portées du compte : jamais relayé
            const target =
              event && typeof event === 'object'
                ? (event as { competitionId?: unknown }).competitionId
                : undefined;
            if (
              visibility &&
              typeof target === 'string' &&
              !canSeeCompetition(visibility, target)
            ) {
              return;
            }
            socket.emit(WS_API_EVENTS.event, id, event);
          });
          subs.get(id)?.();
          subs.set(id, off);
          reply({ ok: true, data: null });
        } catch (e) {
          reply(fail(e));
        }
      }
    );

    socket.on(WS_API_EVENTS.unsubscribe, (id: unknown) => {
      if (typeof id === 'string') release(id);
    });
  });
}
