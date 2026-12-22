/**
 * BPM - Escrime - Espace « Vue DT » du serveur distant (#1981 lot 3, docs/adr/0020)
 * Mot de passe haché, jeton en cookie bp_dt_token (8 h), désactivé par défaut. Branche
 * l'adaptateur WebSocket du contrat (/api, lecture seule) avec les limites des autres sockets :
 * plafond de connexions par IP, seau à jetons par socket. Les comptes des postes clients passent
 * par le serveur du mode Client-Serveur (station/stationApi.ts, docs/adr/0029), pas par celui-ci.
 * Licensed under GPL-3.0
 */
import type express from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import type { Server as SocketIOServer, Namespace } from 'socket.io';
import {
  assertPasswordStrength,
  hashPassword,
  issueToken,
  isTokenValid,
  readCookie,
  sendLoginLimited,
  verifyPasswordAsync,
  TOKEN_TTL_MS,
  type LoginGuard,
} from './auth';
import { isLoopbackAddress, normalizeIp } from './network';
import { sendHtmlPage } from './csp';
import type { DatabaseManager } from '../../database';
import { registerWsApi, WS_API_NAMESPACE, type WsPrincipal } from '../engine/api/wsAdapter';
import { emitChangeVia } from '../mcp/mcpDomain';
import { emitCompetitionEvent } from '../ipc/dbHandlers';
import { juryAuthorOf } from '../engine/commands/artisticAccess';
import type { JuryAccess } from './juryAccess';
import type { CommandContext, DtViewPort } from '../engine/commands/context';
import { logger, LogCategory } from '../../shared/services/logger';

export const DT_COOKIE = 'bp_dt_token';

/** Coquille de la page (entrée Webpack `dt`, webpack.dt.config.js) ; langue et titre posés par la page */
export const DT_PAGE_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>BPM - Escrime</title>
<link rel="stylesheet" href="/dt/dt.css">
</head>
<body>
<div id="root"></div>
<script src="/dt/dt.js"></script>
</body>
</html>
`;
export const DT_LOGIN_PATH = '/api/dt/login';
const LOGIN_TARGET = 'dt';

export interface DtViewStatus {
  enabled: boolean;
  configured: boolean;
}

export interface DtViewLimits {
  maxSocketsPerIp: number;
  eventBurst: number;
  eventsPerSec: number;
}

/** Champs et méthodes du serveur distant lus par mount() (liveContext, #1896) */
export interface DtViewHost {
  readonly app: express.Application;
  readonly io: SocketIOServer;
  readonly db: DatabaseManager;
  readonly loginGuard: LoginGuard;
  /** Espace Jury de l'escrime artistique (docs/adr/0098), branché sur le même /api */
  readonly juryAccess: JuryAccess;
  readonly session: { competitionId?: string } | null;
  readonly MAX_SOCKETS_PER_IP: number;
  readonly SOCKET_EVENT_BURST: number;
  readonly SOCKET_EVENTS_PER_SEC: number;
  getClientIp(req: express.Request): string;
}

export const DT_VIEW_CONTEXT_KEYS = {
  state: [
    'app',
    'io',
    'db',
    'loginGuard',
    'juryAccess',
    'session',
    'MAX_SOCKETS_PER_IP',
    'SOCKET_EVENT_BURST',
    'SOCKET_EVENTS_PER_SEC',
  ],
  methods: ['getClientIp'],
} as const;

export class DtViewAccess implements DtViewPort {
  private enabled = false;
  private password: string | null = null;
  readonly tokens = new Map<string, number>();
  private nsp: Namespace | null = null;

  status(): DtViewStatus {
    return { enabled: this.enabled, configured: !!this.password };
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.revoke();
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Vue DT ${enabled ? 'ouverte' : 'fermée'}`
    );
  }

  /** Vide : mot de passe retiré (espace inaccessible). Tout changement ferme les sessions. */
  setPassword(password: string): void {
    assertPasswordStrength(password);
    this.password = password ? hashPassword(password) : null;
    this.revoke();
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Mot de passe Vue DT ${password ? 'défini' : 'supprimé'}`
    );
  }

  isAuthorized(cookieHeader: string | undefined): boolean {
    if (!this.enabled || !this.password) return false;
    return isTokenValid(this.tokens, readCookie(cookieHeader, DT_COOKIE));
  }

  /** Jetons invalidés et vues DT ouvertes déconnectées */
  private revoke(): void {
    this.tokens.clear();
    void this.disconnectAll();
  }

  private async disconnectAll(): Promise<void> {
    if (!this.nsp) return;
    for (const socket of await this.nsp.fetchSockets()) socket.disconnect(true);
  }

  /** Appelant de /api : vue DT (cookie de l'espace), sinon refusé */
  authenticate(handshake: { headers: { cookie?: string } }): WsPrincipal | null {
    return this.isAuthorized(handshake.headers.cookie) ? { kind: 'dtView' } : null;
  }

  /** Serveur arrêté */
  detach(): void {
    this.nsp = null;
  }

  /** Routes de connexion et espace de noms /api sur le serveur distant de l'épreuve */
  mount(host: DtViewHost): void {
    // Épreuve de la session en cours (pas l'entraînement)
    const served = () => {
      const id = host.session?.competitionId;
      return id && id !== '__training__' ? id : undefined;
    };
    this.registerRoutes(host.app, {
      loginGuard: host.loginGuard,
      clientIp: req => host.getClientIp(req),
      competitionId: served,
    });
    host.juryAccess.registerRoutes(host.app, {
      loginGuard: host.loginGuard,
      clientIp: req => host.getClientIp(req),
    });
    this.attach(
      host.io,
      { db: host.db, emitChange: () => undefined },
      served,
      {
        maxSocketsPerIp: host.MAX_SOCKETS_PER_IP,
        eventBurst: host.SOCKET_EVENT_BURST,
        eventsPerSec: host.SOCKET_EVENTS_PER_SEC,
      },
      host.juryAccess
    );
  }

  registerRoutes(
    app: express.Application,
    deps: {
      loginGuard: LoginGuard;
      clientIp: (req: express.Request) => string;
      /** Épreuve servie : donnée à la page une fois connectée */
      competitionId?: () => string | undefined;
    }
  ): void {
    // Débit par IP, en plus de LoginGuard (connexion) : 60 requêtes/min sur l'espace
    const limiter = rateLimit({
      windowMs: 60_000,
      limit: 60,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      keyGenerator: req => ipKeyGenerator(deps.clientIp(req)),
      message: { success: false, error: 'too_many_attempts' },
    });
    app.get('/api/dt/status', limiter, (req, res) => {
      const authenticated = this.isAuthorized(req.headers.cookie);
      const competitionId = authenticated ? deps.competitionId?.() : undefined;
      res.json({ ...this.status(), authenticated, ...(competitionId ? { competitionId } : {}) });
    });

    // Page de la vue DT : coquille HTML en mémoire (CSP avec nonce), bundle dist/remote/dt
    app.get(['/dt', '/dt/'], limiter, (_req, res) => sendHtmlPage(res, DT_PAGE_HTML));

    app.post(DT_LOGIN_PATH, limiter, async (req, res) => {
      const ip = deps.clientIp(req);
      const limited = deps.loginGuard.check(ip, LOGIN_TARGET);
      if (limited) return sendLoginLimited(res, limited);
      if (!this.enabled || !this.password) {
        return res.status(403).json({ success: false, closed: true });
      }
      const { password } = (req.body ?? {}) as { password?: unknown };
      if (!(await verifyPasswordAsync(password, this.password))) {
        await deps.loginGuard.recordFailure(ip, LOGIN_TARGET);
        return res.status(401).json({ success: false, error: 'wrong_password' });
      }
      deps.loginGuard.recordSuccess(ip);
      const token = issueToken(this.tokens);
      res.setHeader(
        'Set-Cookie',
        `${DT_COOKIE}=${token}; HttpOnly; SameSite=Strict; Max-Age=${TOKEN_TTL_MS / 1000}; Path=/${req.secure ? '; Secure' : ''}`
      );
      res.json({ success: true });
    });
  }

  /** Espace de noms /api : jeton exigé à la poignée de main, limites des sockets */
  attach(
    io: SocketIOServer,
    ctx: CommandContext,
    competitionId: () => string | undefined,
    limits: DtViewLimits,
    jury?: JuryAccess
  ): void {
    const nsp = io.of(WS_API_NAMESPACE);
    this.nsp = nsp;
    jury?.bind(nsp);
    // Jeton d'abord : un socket refusé n'entre pas dans le décompte par IP
    registerWsApi(nsp, ctx, {
      competitionId,
      authenticate: handshake =>
        this.authenticate(handshake) ?? jury?.authenticate(handshake) ?? null,
      // Juré connecté par code (ADR-0098) : écritures au nom du juge, écran du poste prévenu
      ...(jury
        ? {
            juryContext: (judgeId: string) => ({
              ...ctx,
              actor: { source: 'tablet' as const, author: juryAuthorOf(judgeId) },
              emitChange: emitChangeVia((type, id) => emitCompetitionEvent(type, id)),
            }),
            juryValid: (p: Extract<WsPrincipal, { kind: 'jury' }>) => jury.isValid(p),
          }
        : {}),
    });
    limitSockets(nsp, limits);
  }
}

/** Plafond de sockets par IP (hors boucle locale), seau à jetons par socket */
export function limitSockets(nsp: Namespace, limits: DtViewLimits): void {
  const perIp = new Map<string, number>();
  nsp.use((socket, next) => {
    const ip = normalizeIp(socket.handshake.address);
    const count = (perIp.get(ip) ?? 0) + 1;
    if (count > limits.maxSocketsPerIp && !isLoopbackAddress(ip)) {
      return next(new Error('too_many_connections'));
    }
    perIp.set(ip, count);
    socket.on('disconnect', () => {
      const n = (perIp.get(ip) ?? 1) - 1;
      if (n <= 0) perIp.delete(ip);
      else perIp.set(ip, n);
    });
    let tokens = limits.eventBurst;
    let last = Date.now();
    socket.use((_packet, nextPacket) => {
      const now = Date.now();
      tokens = Math.min(limits.eventBurst, tokens + ((now - last) / 1000) * limits.eventsPerSec);
      last = now;
      if (tokens < 1) {
        socket.disconnect(true);
        return;
      }
      tokens -= 1;
      nextPacket();
    });
    next();
  });
}
