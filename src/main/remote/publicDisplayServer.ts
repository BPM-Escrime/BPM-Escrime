/**
 * BPM - Escrime - Serveur d'affichage public HTTP (ADR-0065, #2642)
 * Second écoute, en clair et en lecture seule, pour la source navigateur d'OBS (Chromium refuse
 * le certificat auto-signé). Seules les routes de publicDisplay.ts sont servies ; le rôle Socket.IO
 * accepté est `overlay`. Aucun cookie, aucune authentification, aucune écriture.
 * Licensed under GPL-3.0
 */
import express from 'express';
import { createServer, type Server } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import type { Arena, ArenaUpdate } from '../../shared/types/remote';
import { logger, LogCategory, toError } from '../../shared/services/logger';
import { sendStored, type StoredBody } from './pageStore';
import { isAllowedOrigin } from './serverSetup';
import { withMatchPhase } from './arenaBroadcast';
import { buildObsJson, displayObsJson } from './obsJson';
import {
  displayArena,
  isPublicDisplayAsset,
  projectDisplayUpdate,
  publicDisplayRoute,
} from './publicDisplay';

const NET = LogCategory.NETWORK;

/** Services du serveur de saisie utilisés par l'affichage public (lecture seule). */
export interface PublicDisplayDeps {
  getArena(arenaId: string): Arena | null;
  /** Dernière mise à jour connue de l'arène (tampon de replay), pour le premier join. */
  getLastUpdate(arenaId: string): ArenaUpdate | undefined;
  /** Endpoint JSON de l'overlay réduit à l'affichage, ou null si l'arène n'existe pas */
  getObsJson(arenaId: string): Record<string, unknown> | null;
  sendHtml(name: string, res: express.Response): void;
  sendAsset(req: express.Request, res: express.Response): boolean;
  /** Langue du poste, transmise à l'overlay par `?lang=` (pas de route /api/config, ADR-0065, #2870). */
  getLang(): string;
}

export interface PublicDisplayStatus {
  enabled: boolean;
  port?: number;
  error?: string;
}

/** Lecture seule de l'état du serveur de saisie (liveContext, #1896) */
export const PUBLIC_DISPLAY_KEYS = {
  state: [
    'arenaCards',
    'arenaEventBuffer',
    'arenaSuddenDeath',
    'arenaTouches',
    'arenaWaitingOvertime',
    'assets',
    'currentLang',
    'sessionMatches',
    'sessionWeapon',
    'staticFiles',
  ],
  methods: ['getArena', 'sendHtmlFromMemory'],
} as const;

interface PublicDisplaySource {
  arenaEventBuffer: Map<string, Array<{ event: ArenaUpdate; timestamp: number }>>;
  arenaCards: Map<string, { cardsA: string[]; cardsB: string[] }>;
  arenaSuddenDeath: Map<string, boolean>;
  arenaTouches: Map<string, { touchesA: string[]; touchesB: string[] }>;
  arenaWaitingOvertime: Map<string, boolean>;
  sessionWeapon: string | null | undefined;
  currentLang: string;
  assets: Map<string, StoredBody>;
  sessionMatches: Parameters<typeof withMatchPhase>[1];
  staticFiles: Map<string, StoredBody>;
  getArena(arenaId: string): Arena | null;
  sendHtmlFromMemory(name: string, res: express.Response): void;
}

/**
 * Affichage public du serveur de saisie : dépendances lues dans son état (liveContext, #1896).
 * `read` renvoie le contexte d'accesseurs pour une liste de clés.
 */
export function createPublicDisplay(
  read: (keys: typeof PUBLIC_DISPLAY_KEYS) => PublicDisplaySource
): PublicDisplay {
  return new PublicDisplay(publicDisplayDeps(read(PUBLIC_DISPLAY_KEYS)));
}

export function publicDisplayDeps(src: PublicDisplaySource): PublicDisplayDeps {
  return {
    // Phase du match (poule, tour du tableau) : l'overlay l'affiche sous le chrono (#2846)
    getArena: id => {
      const arena = src.getArena(id);
      return arena
        ? { ...arena, currentMatch: withMatchPhase(arena.currentMatch, src.sessionMatches) }
        : null;
    },
    getLastUpdate: id => {
      const buf = src.arenaEventBuffer.get(id);
      const last = buf?.[buf.length - 1]?.event;
      if (!last) return last;
      // La dernière mise à jour ne porte pas forcément les cartons (#2845)
      const cards = src.arenaCards.get(id);
      return cards ? { ...last, cardsA: cards.cardsA, cardsB: cards.cardsB } : last;
    },
    getObsJson: id => {
      const arena = src.getArena(id);
      if (!arena) return null;
      return displayObsJson(
        buildObsJson({
          arenaId: id,
          arena,
          weapon: src.sessionWeapon,
          touches: src.arenaTouches.get(id),
          cards: src.arenaCards.get(id),
          suddenDeath: src.arenaSuddenDeath.get(id),
          waitingOvertime: src.arenaWaitingOvertime.get(id),
        })
      );
    },
    getLang: () => src.currentLang,
    sendHtml: (name, res) => src.sendHtmlFromMemory(name, res),
    sendAsset: (req, res) => {
      const item = src.assets.get(req.path) ?? src.staticFiles.get(req.path);
      if (!item) return false;
      sendStored(req, res, item);
      return true;
    },
  };
}

const roomOf = (arenaId: string): string => `arena:${arenaId}`;

export class PublicDisplay {
  private server: Server | null = null;
  private io: SocketIOServer | null = null;
  private listeningPort: number | undefined;
  private lastError: string | undefined;

  constructor(private readonly deps: PublicDisplayDeps) {}

  status(): PublicDisplayStatus {
    return {
      enabled: this.server !== null,
      ...(this.listeningPort !== undefined ? { port: this.listeningPort } : {}),
      ...(this.lastError ? { error: this.lastError } : {}),
    };
  }

  /** Démarre (ou redémarre) l'écoute d'affichage. Échec : erreur gardée pour le configurateur. */
  async start(port: number, host: string): Promise<void> {
    await this.stop();
    const app = this.buildApp();
    const server = createServer(app);
    const io = new SocketIOServer(server, {
      maxHttpBufferSize: 1e5,
      allowRequest: (req, callback) => {
        callback(null, isAllowedOrigin(req.headers.origin, req.headers.host));
      },
    });
    io.on('connection', socket => {
      socket.on('join_arena', (data: { arenaId?: unknown; role?: unknown } | null) => {
        // Seul le rôle overlay est accepté : kiosque, arbitre et spectateur sont refusés
        if (!data || typeof data.arenaId !== 'string' || data.role !== 'overlay') {
          socket.disconnect(true);
          return;
        }
        if (!this.deps.getArena(data.arenaId)) return;
        socket.join(roomOf(data.arenaId));
        const last = this.deps.getLastUpdate(data.arenaId);
        if (last) socket.emit(`arena:${data.arenaId}:update`, projectDisplayUpdate(last));
      });
    });

    try {
      await new Promise<void>((resolve, reject) => {
        const onError = (err: Error) => reject(err);
        server.once('error', onError);
        server.listen(port, host, () => {
          server.off('error', onError);
          resolve();
        });
      });
    } catch (err) {
      io.close();
      this.lastError = toError(err).message;
      logger.error(NET, `[PublicDisplay] Port ${port} indisponible`, toError(err));
      throw err;
    }
    server.on('error', err => logger.error(NET, '[PublicDisplay] erreur', toError(err)));
    this.server = server;
    this.io = io;
    this.listeningPort = port;
    this.lastError = undefined;
    logger.info(NET, `[PublicDisplay] Affichage HTTP en lecture seule sur le port ${port}`);
  }

  /** Ferme l'écoute et les sockets d'affichage (sans effet si désactivé). */
  async stop(): Promise<void> {
    const server = this.server;
    const io = this.io;
    this.server = null;
    this.io = null;
    this.listeningPort = undefined;
    if (!server) return;
    io?.disconnectSockets(true);
    await new Promise<void>(resolve => {
      server.close(() => resolve());
      server.closeAllConnections?.();
    });
    io?.close();
    logger.info(NET, '[PublicDisplay] Affichage HTTP arrêté');
  }

  /** Diffuse une mise à jour d'arène aux overlays en lecture seule (projetée). */
  broadcast(arenaId: string, update: ArenaUpdate): void {
    if (!this.io) return;
    this.io.to(roomOf(arenaId)).emit(`arena:${arenaId}:update`, projectDisplayUpdate(update));
  }

  private buildApp(): express.Express {
    const app = express();
    app.disable('x-powered-by');
    app.use((_req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      next();
    });
    app.use((req, res) => {
      const route = publicDisplayRoute(req.method, req.path);
      if (!route) return res.status(404).end();
      if (route.kind === 'overlay') {
        // Langue du poste : redirection vers `?lang=` (l'overlay ne peut pas lire /api/config ici, #2870)
        if (!new URL(req.originalUrl, 'http://x').searchParams.has('lang')) {
          const url = new URL(req.originalUrl, 'http://x');
          url.searchParams.set('lang', this.deps.getLang());
          return res.redirect(302, url.pathname + url.search);
        }
        return this.deps.sendHtml('overlay.html', res);
      }
      if (route.kind === 'asset') {
        if (isPublicDisplayAsset(req.path) && this.deps.sendAsset(req, res)) return;
        return res.status(404).end();
      }
      if (route.kind === 'obsJson') {
        const view = this.deps.getObsJson(route.arenaId);
        return view ? res.json(view) : res.status(404).json({ error: 'arena_not_found' });
      }
      const arena = this.deps.getArena(route.arenaId);
      if (!arena) return res.status(404).json({ error: 'arena_not_found' });
      return res.json(displayArena(arena));
    });
    return app;
  }
}
