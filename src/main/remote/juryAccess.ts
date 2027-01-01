/**
 * BPM - Escrime - Espace « Jury » du serveur distant (escrime artistique, docs/adr/0098)
 * Un code par juge, et un pour le président qui ne note pas (docs/adr/0127 § 8), tiré par le serveur, rendu une fois à la Direction ; seules les empreintes
 * scrypt restent, en mémoire (jamais au journal, en base ni dans un log). Un code juste pose le
 * cookie bp_jury_token (HttpOnly, 8 h), lié à { épreuve, juge } ; il authentifie l'appelant `jury`
 * de /api (liste blanche : wsAdapter.JURY_OPERATIONS). Fermer, recomposer le jury, régénérer ou
 * arrêter le serveur invalide codes, jetons et sockets.
 * Licensed under GPL-3.0
 */
import { randomBytes, randomInt } from 'crypto';
import type express from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import type { Namespace } from 'socket.io';
import {
  hashPassword,
  MAX_TOKENS_PER_SCOPE,
  readCookie,
  sendLoginLimited,
  TOKEN_TTL_MS,
  verifyPasswordAsync,
  type LoginGuard,
} from './auth';
import { sendHtmlPage } from './csp';
import type { WsPrincipal } from '../engine/api/wsAdapter';
import type { JuryAccessPort } from '../engine/commands/context';
import { logger, LogCategory } from '../../shared/services/logger';

export const JURY_COOKIE = 'bp_jury_token';
export const JURY_LOGIN_PATH = '/api/jury/login';
const LOGIN_TARGET = 'jury';

/** Alphabet sans ambiguïté (ni 0/O, ni 1/I/L) : 32 signes, 10 signes = 50 bits */
export const JURY_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const JURY_CODE_LENGTH = 10;

/** Coquille de la page (entrée Webpack `jury`, webpack.jury.config.js) */
export const JURY_PAGE_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>BPM - Escrime</title>
<link rel="stylesheet" href="/jury/jury.css">
</head>
<body>
<div id="root"></div>
<script src="/jury/jury.js"></script>
</body>
</html>
`;

export function newJuryCode(): string {
  let code = '';
  for (let i = 0; i < JURY_CODE_LENGTH; i++) {
    code += JURY_CODE_ALPHABET[randomInt(JURY_CODE_ALPHABET.length)];
  }
  return code;
}

/** Saisie tolérante : majuscules, sans espaces ni tirets (le code se lit à voix haute) */
export function normalizeJuryCode(raw: unknown): string {
  return typeof raw === 'string' ? raw.toUpperCase().replace(/[\s-]/g, '') : '';
}

interface JurySession {
  judgeId: string;
  sessionId: string;
  expiresAt: number;
}

export class JuryAccess implements JuryAccessPort {
  private enabled = false;
  /** Empreinte du code de chaque juge (jamais le code) */
  private hashes = new Map<string, string>();
  private readonly sessions = new Map<string, JurySession>();
  private nsp: Namespace | null = null;
  private servedAt: string | undefined;

  constructor(private readonly served: () => string | undefined = () => undefined) {}

  status(): { enabled: boolean; judgeIds: string[]; connectedJudgeIds: string[] } {
    const connected = new Set<string>();
    for (const socket of this.nsp?.sockets.values() ?? []) {
      const principal = (socket.data as { principal?: WsPrincipal }).principal;
      if (principal?.kind === 'jury') connected.add(principal.judgeId);
    }
    return {
      enabled: this.enabled,
      judgeIds: [...this.hashes.keys()],
      connectedJudgeIds: [...connected],
    };
  }

  /** Espace de noms /api de l'épreuve : les sockets des jurés y sont fermés à la révocation */
  bind(nsp: Namespace | null): void {
    this.nsp = nsp;
  }

  open(judgeIds: readonly string[]): { judgeId: string; code: string }[] {
    const codes = [...new Set(judgeIds)].map(judgeId => ({ judgeId, code: newJuryCode() }));
    // Anciens codes et sessions d'abord : un code remplace l'autre (ADR-0098 § 7)
    this.revokeCodes();
    this.hashes = new Map(codes.map(c => [c.judgeId, hashPassword(c.code)]));
    this.enabled = true;
    this.servedAt = this.served();
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Espace Jury ouvert (${codes.length} codes)`
    );
    return codes;
  }

  close(): void {
    this.enabled = false;
    this.revokeCodes();
    logger.info(LogCategory.NETWORK, '[RemoteScoreServer] Espace Jury fermé');
  }

  revokeCodes(): void {
    this.hashes = new Map();
    this.sessions.clear();
    void this.disconnectAll();
  }

  private async disconnectAll(): Promise<void> {
    if (!this.nsp) return;
    try {
      for (const socket of await this.nsp.fetchSockets()) {
        if ((socket.data as { principal?: WsPrincipal }).principal?.kind === 'jury') {
          socket.disconnect(true);
        }
      }
    } catch (e) {
      // Serveur déjà arrêté : plus de socket à fermer
      logger.warn(LogCategory.NETWORK, '[RemoteScoreServer] Sockets des jurés non fermés', e);
    }
  }

  private sessionOf(cookieHeader: string | undefined): JurySession | null {
    if (!this.enabled) return null;
    const token = readCookie(cookieHeader, JURY_COOKIE);
    const session = token ? this.sessions.get(token) : undefined;
    if (!session) return null;
    if (Date.now() >= session.expiresAt) {
      this.sessions.delete(token as string);
      return null;
    }
    // Épreuve servie changée depuis l'ouverture : le code ne vaut plus
    if (!this.servedAt || this.served() !== this.servedAt) return null;
    return session;
  }

  /** Appelant de /api : juré du cookie de l'espace, sinon refusé */
  authenticate(handshake: { headers: { cookie?: string } }): WsPrincipal | null {
    const session = this.sessionOf(handshake.headers.cookie);
    if (!session || !this.servedAt) return null;
    return {
      kind: 'jury',
      competitionId: this.servedAt,
      judgeId: session.judgeId,
      sessionId: session.sessionId,
    };
  }

  /** Session encore vivante (relu à chaque appel : une révocation ferme le socket) */
  isValid(principal: Extract<WsPrincipal, { kind: 'jury' }>): boolean {
    if (!this.enabled || this.servedAt !== principal.competitionId) return false;
    for (const s of this.sessions.values()) {
      if (s.sessionId === principal.sessionId && Date.now() < s.expiresAt) {
        return this.hashes.has(s.judgeId);
      }
    }
    return false;
  }

  /** Code juste : le juge qu'il ouvre, sinon null. Un seul scrypt par juge, en parallèle. */
  private async judgeOfCode(code: string): Promise<string | null> {
    const entries = [...this.hashes];
    const results = await Promise.all(entries.map(([, hash]) => verifyPasswordAsync(code, hash)));
    const hit = results.findIndex(Boolean);
    return hit >= 0 ? entries[hit][0] : null;
  }

  private issue(judgeId: string): string {
    const now = Date.now();
    for (const [t, s] of this.sessions) if (now >= s.expiresAt) this.sessions.delete(t);
    while (this.sessions.size >= MAX_TOKENS_PER_SCOPE) {
      const oldest = this.sessions.keys().next().value;
      if (oldest === undefined) break;
      this.sessions.delete(oldest);
    }
    const token = randomBytes(32).toString('hex');
    this.sessions.set(token, {
      judgeId,
      sessionId: randomBytes(6).toString('hex'),
      expiresAt: now + TOKEN_TTL_MS,
    });
    return token;
  }

  registerRoutes(
    app: express.Application,
    deps: { loginGuard: LoginGuard; clientIp: (req: express.Request) => string }
  ): void {
    const limiter = rateLimit({
      windowMs: 60_000,
      limit: 60,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      keyGenerator: req => ipKeyGenerator(deps.clientIp(req)),
      message: { success: false, error: 'too_many_attempts' },
    });
    app.get('/api/jury/status', limiter, (req, res) => {
      const session = this.sessionOf(req.headers.cookie);
      res.json({
        enabled: this.enabled,
        authenticated: !!session,
        ...(session && this.servedAt
          ? { competitionId: this.servedAt, judgeId: session.judgeId }
          : {}),
      });
    });
    app.get(['/jury', '/jury/'], limiter, (_req, res) => sendHtmlPage(res, JURY_PAGE_HTML));
    app.post(JURY_LOGIN_PATH, limiter, async (req, res) => {
      const ip = deps.clientIp(req);
      const limited = deps.loginGuard.check(ip, LOGIN_TARGET);
      if (limited) return sendLoginLimited(res, limited);
      if (!this.enabled || this.hashes.size === 0) {
        return res.status(403).json({ success: false, closed: true });
      }
      const code = normalizeJuryCode((req.body as { code?: unknown } | undefined)?.code);
      const judgeId = code.length === JURY_CODE_LENGTH ? await this.judgeOfCode(code) : null;
      if (!judgeId) {
        await deps.loginGuard.recordFailure(ip, LOGIN_TARGET);
        return res.status(401).json({ success: false, error: 'wrong_password' });
      }
      deps.loginGuard.recordSuccess(ip);
      res.setHeader(
        'Set-Cookie',
        `${JURY_COOKIE}=${this.issue(judgeId)}; HttpOnly; SameSite=Strict; Max-Age=${TOKEN_TTL_MS / 1000}; Path=/${req.secure ? '; Secure' : ''}`
      );
      res.json({ success: true });
    });
  }

  /** Serveur arrêté : codes et sessions tombent avec lui */
  detach(): void {
    // Sockets des jurés fermés avant d'oublier l'espace de noms
    void this.disconnectAll();
    this.enabled = false;
    this.hashes = new Map();
    this.sessions.clear();
    this.nsp = null;
  }
}
