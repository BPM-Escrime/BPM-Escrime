/**
 * BPM - Escrime - Accès des comptes au serveur du mode Client-Serveur (#1982, docs/adr/0029)
 * Connexion par identifiant et mot de passe (POST /api/station/login), jeton présenté à la
 * poignée de main de /api (`auth.token` ou cookie bp_station_token), droits du rôle
 * (wsAdapter, decideAccess), toutes les épreuves du poste ; sessions fermées à la révocation.
 * Servi par le seul serveur du mode Client-Serveur (stationServer.ts), jamais par les serveurs
 * distants des épreuves.
 * Licensed under GPL-3.0
 */
import type express from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import type { Server as SocketIOServer, Namespace } from 'socket.io';
import { readCookie, sendLoginLimited, TOKEN_TTL_MS, type LoginGuard } from '../remote/auth';
import { limitSockets, type DtViewLimits } from '../remote/dtView';
import { normalizeIp } from '../remote/network';
import type { ClientSessionInfo } from './closeGuard';
import {
  registerWsApi,
  WS_API_NAMESPACE,
  type WsApiOptions,
  type WsPrincipal,
} from '../engine/api/wsAdapter';
import { registerUploadRoute, type UploadDeps } from './stationUpload';
import { CommandError, type CommandContext } from '../engine/commands/context';
import { stationAccounts, type StationAccounts } from '../stationAccounts';
import { emitChangeVia } from '../mcp/mcpDomain';
import { emitCompetitionEvent } from '../ipc/dbHandlers';
import { logger, LogCategory } from '../../shared/services/logger';

export const STATION_COOKIE = 'bp_station_token';
export const STATION_LOGIN_PATH = '/api/station/login';
/** Changement du mot de passe du compte initial, servi seulement en mode --server (ADR-0060) */
export const STATION_PASSWORD_PATH = '/api/station/password';
const LOGIN_TARGET = 'station';

/** Clé du verrou de connexion : l'adresse, ou compte + adresse en --server (ADR-0080 point 4) */
function lockKey(deps: { lockByAccount?: boolean }, ip: string, login: unknown): string {
  if (!deps.lockByAccount) return ip;
  return `${ip}|${typeof login === 'string' ? login.trim().toLowerCase().slice(0, 64) : ''}`;
}

export class StationApiAccess {
  private nsp: Namespace | null = null;
  private offRevoked: (() => void) | null = null;

  /** Comptes du poste (port du poste) ; remplaçable par les tests */
  constructor(private readonly accounts: () => StationAccounts | null = stationAccounts) {}

  /** Appelant de /api : compte au jeton de session valide, sinon refusé */
  authenticate(handshake: {
    headers: { cookie?: string };
    auth?: Record<string, unknown>;
  }): WsPrincipal | null {
    const token =
      typeof handshake.auth?.token === 'string'
        ? handshake.auth.token
        : readCookie(handshake.headers.cookie, STATION_COOKIE);
    const session = this.accounts()?.resolveSession(token);
    return session
      ? { kind: 'account', accountId: session.account.id, sessionId: session.sessionId }
      : null;
  }

  /** Postes clients connectés : compte, adresse, heure de connexion (fermeture, #2483) */
  sessions(): ClientSessionInfo[] {
    if (!this.nsp) return [];
    const list: ClientSessionInfo[] = [];
    for (const socket of this.nsp.sockets.values()) {
      const principal = (socket.data as { principal?: WsPrincipal }).principal;
      if (principal?.kind !== 'account') continue;
      list.push({
        login: this.accounts()?.get(principal.accountId)?.login ?? principal.accountId,
        address: normalizeIp(socket.handshake.address),
        connectedAt: socket.handshake.issued,
        sessionId: principal.sessionId,
      });
    }
    return list;
  }

  /**
   * Serveur arrêté : postes clients déconnectés par le serveur (ils reviennent au poste seul,
   * sans tenter de reconnexion), plus d'écoute des révocations
   */
  detach(): void {
    for (const socket of this.nsp?.sockets.values() ?? []) socket.disconnect(true);
    this.offRevoked?.();
    this.offRevoked = null;
    this.nsp = null;
  }

  /** Route de connexion : jeton en réponse (client Electron) et en cookie HttpOnly */
  registerRoutes(
    app: express.Application,
    deps: {
      loginGuard: LoginGuard;
      clientIp: (req: express.Request) => string;
      /** Mode --server : route de changement du mot de passe initial */
      initialPasswordChange?: boolean;
      /** --server : le verrou de connexion compte par compte et adresse (ADR-0080 point 4) */
      lockByAccount?: boolean;
    }
  ): void {
    // Débit par IP, en plus de LoginGuard : 60 requêtes/min
    const limiter = rateLimit({
      windowMs: 60_000,
      limit: 60,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      keyGenerator: req => ipKeyGenerator(deps.clientIp(req)),
      message: { success: false, error: 'too_many_attempts' },
    });
    app.post(STATION_LOGIN_PATH, limiter, async (req, res) => {
      const { login, password } = (req.body ?? {}) as { login?: unknown; password?: unknown };
      const ip = deps.clientIp(req);
      const lock = lockKey(deps, ip, login);
      const limited = deps.loginGuard.check(ip, LOGIN_TARGET, lock);
      if (limited) return sendLoginLimited(res, limited);
      const accounts = this.accounts();
      if (!accounts?.hasAccounts()) {
        return res.status(403).json({ success: false, closed: true });
      }
      const account = await accounts.authenticate(login, password);
      if (!account) {
        await deps.loginGuard.recordFailure(ip, LOGIN_TARGET, lock);
        return res.status(401).json({ success: false, error: 'invalid_credentials' });
      }
      // Compte initial : aucun jeton tant que le mot de passe par défaut n'est pas changé
      if (accounts.requiresPasswordChange(account.id)) {
        deps.loginGuard.recordSuccess(ip, lock);
        return res.status(403).json({ success: false, error: 'password_change_required' });
      }
      deps.loginGuard.recordSuccess(ip, lock);
      const session = accounts.openSession(account.id);
      logger.info(LogCategory.NETWORK, `[StationServer] Compte connecté : ${account.id}`);
      res.setHeader(
        'Set-Cookie',
        `${STATION_COOKIE}=${session.token}; HttpOnly; SameSite=Strict; Max-Age=${TOKEN_TTL_MS / 1000}; Path=/${req.secure ? '; Secure' : ''}`
      );
      res.json({
        success: true,
        token: session.token,
        sessionId: session.sessionId,
        expiresAt: session.expiresAt,
        account: {
          id: account.id,
          login: account.login,
          role: account.role,
          competitionIds: account.competitionIds,
        },
      });
    });

    if (deps.initialPasswordChange) {
      app.post(STATION_PASSWORD_PATH, limiter, async (req, res) => {
        const body = (req.body ?? {}) as {
          login?: unknown;
          password?: unknown;
          newPassword?: unknown;
        };
        const ip = deps.clientIp(req);
        const lock = lockKey(deps, ip, body.login);
        const limited = deps.loginGuard.check(ip, LOGIN_TARGET, lock);
        if (limited) return sendLoginLimited(res, limited);
        const accounts = this.accounts();
        if (!accounts) return res.status(403).json({ success: false, closed: true });
        try {
          const changed = await accounts.changeInitialPassword(
            body.login,
            body.password,
            body.newPassword
          );
          if (!changed) {
            await deps.loginGuard.recordFailure(ip, LOGIN_TARGET, lock);
            return res.status(401).json({ success: false, error: 'invalid_credentials' });
          }
          deps.loginGuard.recordSuccess(ip, lock);
          logger.info(LogCategory.NETWORK, '[StationServer] Mot de passe du compte initial changé');
          return res.json({ success: true });
        } catch (e) {
          if (e instanceof CommandError) {
            return res.status(400).json({ success: false, error: e.code, message: e.message });
          }
          throw e;
        }
      });
    }
  }

  /** Espace de noms /api : jeton exigé à la poignée de main, limites des sockets */
  attach(
    io: SocketIOServer,
    ctx: CommandContext,
    limits: DtViewLimits,
    serverMode = false,
    addressOf?: (address: string | undefined) => string | undefined
  ): void {
    const nsp = io.of(WS_API_NAMESPACE);
    this.nsp = nsp;
    // Jeton d'abord : un socket refusé n'entre pas dans le décompte par IP
    registerWsApi(nsp, ctx, this.gateOptions(ctx, serverMode, addressOf));
    // Compte supprimé ou mot de passe changé : ses sockets sont fermés
    this.offRevoked?.();
    this.offRevoked =
      this.accounts()?.onRevoked(accountId => {
        void this.disconnectAccount(accountId);
      }) ?? null;
    limitSockets(nsp, limits);
  }

  /** Envoi HTTP des gros fichiers, `--server` seulement (docs/adr/0110) : même porte que /api */
  registerUpload(
    app: express.Application,
    ctx: CommandContext,
    tmpDir: string,
    addressOf?: (address: string | undefined) => string | undefined,
    /** Bornes de l'envoi (tests) */
    limits: Partial<
      Pick<UploadDeps, 'idleMs' | 'totalMs' | 'maxFileBytes' | 'maxArchiveBytes' | 'ratePerMinute'>
    > = {}
  ): void {
    registerUploadRoute(app, {
      ...limits,
      authenticate: cookie => this.authenticate({ headers: { cookie } }),
      gateOptions: this.gateOptions(ctx, true, addressOf),
      ctx,
      addressOf,
      tmpDir,
    });
  }

  /** Options de la porte d'un compte, communes à Socket.IO et à l'envoi HTTP */
  private gateOptions(
    ctx: CommandContext,
    serverMode: boolean,
    addressOf?: (address: string | undefined) => string | undefined
  ): WsApiOptions {
    return {
      // Pas d'épreuve propre : toutes celles du poste, portée du compte en écriture
      competitionId: () => undefined,
      authenticate: handshake => this.authenticate(handshake),
      account: id => {
        const account = this.accounts()?.get(id);
        // Compte entier : rôles, portées et attributions comptent (ADR-0054 §§ 2-4)
        return account ?? null;
      },
      serverMode,
      audit: entry => ctx.station?.audit?.record(entry),
      // Écritures d'un compte : journal à son nom, écran du poste serveur prévenu
      // Garde le port du poste (ctx.station) : sans lui, les fonctions du poste (comptes…) refusent
      accountContext: (author, address) => ({
        ...ctx,
        // Adresse du navigateur, vue par le serveur comme pour la garde réseau (docs/adr/0099 § 3)
        callerAddress: addressOf ? addressOf(address) : address,
        actor: { source: 'station', author },
        emitChange: emitChangeVia((type, id) => emitCompetitionEvent(type, id)),
      }),
    };
  }

  private async disconnectAccount(accountId: string): Promise<void> {
    if (!this.nsp) return;
    for (const socket of await this.nsp.fetchSockets()) {
      const principal = (socket.data as { principal?: WsPrincipal }).principal;
      if (principal?.kind === 'account' && principal.accountId === accountId) {
        socket.disconnect(true);
      }
    }
  }
}
