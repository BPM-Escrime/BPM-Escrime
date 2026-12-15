/**
 * BPM - Escrime - Serveur du mode Client-Serveur (#1982, docs/adr/0029)
 * Un seul serveur par poste pour les postes clients, distinct des serveurs distants des épreuves :
 * route de connexion des comptes et /api (stationApi.ts), toutes les épreuves du poste.
 * Désactivé par défaut ; port 8065, ou le port libre suivant s'il est pris ; HTTPS par défaut
 * (certificat du poste, certManager.ts). Réglages : <userData>/station-server.json.
 * Licensed under GPL-3.0
 */
import fs from 'fs';
import path from 'path';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import type { DatabaseManager } from '../../database';
import { ensureCert } from '../certManager';
import { LoginGuard } from '../remote/auth';
import { normalizeIp, localIPv4Address } from '../remote/network';
import { findFreePort } from '../remote/portProbe';
import { createHttpListener, isAllowedOrigin } from '../remote/serverSetup';
import { stationAccounts, type StationAccounts } from '../stationAccounts';
import { StationApiAccess } from './stationApi';
import { registerStationWeb, stationWebDir } from './stationWeb';
import type { ClientSessionInfo } from './closeGuard';
import type { CommandContext, StationPort } from '../engine/commands/context';
import type { StationServerSettings, StationServerStatus } from '../../shared/types/stationServer';
import { logger, LogCategory, toError } from '../../shared/services/logger';

export const DEFAULT_STATION_PORT = 8065;
export const DEFAULT_STATION_SERVER_SETTINGS: StationServerSettings = {
  enabled: false,
  port: DEFAULT_STATION_PORT,
  useHttps: true,
  startAtLaunch: false,
};
const FILE = 'station-server.json';
/** Nouvelles tentatives sur le port suivant quand l'écoute échoue malgré le sondage (course) */
const START_RETRIES = 3;
/**
 * Limites des sockets. Un poste client porte une application entière sur un seul socket : ouvrir
 * une épreuve envoie une trentaine de requêtes d'un coup (relevé sur deux applications réelles).
 * Le seau de la Vue DT (40, puis 20/s) le coupait dès qu'on changeait vite d'onglet (#2727).
 */
export const STATION_SOCKET_LIMITS = { maxSocketsPerIp: 30, eventBurst: 200, eventsPerSec: 100 };

export function sanitizeStationServerSettings(
  input: Partial<StationServerSettings> | null | undefined
): StationServerSettings {
  const port = Number(input?.port);
  return {
    enabled: input?.enabled === true,
    useHttps: input?.useHttps !== false,
    startAtLaunch: input?.startAtLaunch === true,
    port: Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : DEFAULT_STATION_PORT,
  };
}

export function readStationServerSettings(dir: string): StationServerSettings {
  try {
    return sanitizeStationServerSettings(
      JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8')) as Partial<StationServerSettings>
    );
  } catch {
    return { ...DEFAULT_STATION_SERVER_SETTINGS };
  }
}

function writeStationServerSettings(dir: string, settings: StationServerSettings): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, FILE), JSON.stringify(settings, null, 2));
}

/** Réglages de `--server` pour cette exécution (ADR-0060) ; absent sans l'option */
export function serverRunOverride(input: {
  server: boolean;
  serverPort: number | null;
  serverHttp: boolean;
}): Partial<StationServerSettings> | undefined {
  if (!input.server) return undefined;
  return {
    enabled: true,
    port: input.serverPort ?? DEFAULT_STATION_PORT,
    useHttps: !input.serverHttp,
  };
}

/**
 * Ligne de démarrage de `--server` (ADR-0060) : adresse et empreinte du certificat sur la sortie
 * standard, code de sortie 1 si le serveur n'a pas pu démarrer.
 */
export function stationStartupReport(status: StationServerStatus): {
  code: 0 | 1;
  line: string;
} {
  if (!status.running) return { code: 1, line: status.error ?? 'internal' };
  return {
    code: 0,
    line: JSON.stringify({
      url: status.url,
      ...(status.fingerprint ? { fingerprint: status.fingerprint } : {}),
    }),
  };
}

/** Avertissement du démarrage tant que le compte initial garde son mot de passe (ADR-0060) */
export const INITIAL_PASSWORD_WARNING =
  'Compte admin avec le mot de passe par défaut : à changer à la première connexion.';

/**
 * Démarrage de `--server` (ADR-0060) : écrit la ligne sur la sortie standard, ou l'erreur sur la
 * sortie d'erreur, et rend le code de sortie du process.
 */
export async function startStationForRun(
  apply: () => Promise<StationServerStatus>,
  out: (line: string) => void,
  err: (line: string) => void,
  /** Compte initial encore à changer : avertissement sur la sortie standard (ADR-0060) */
  initialPasswordPending: () => boolean = () => false
): Promise<0 | 1> {
  const report = stationStartupReport(await apply());
  if (report.code !== 0) {
    err(report.line);
    return report.code;
  }
  out(`${report.line}\n`);
  if (initialPasswordPending()) out(`${INITIAL_PASSWORD_WARNING}\n`);
  return report.code;
}

export interface StationServerOptions {
  db: DatabaseManager;
  userDataDir: () => string;
  /** Comptes du poste ; par défaut ceux enregistrés par le port du poste */
  accounts?: () => StationAccounts | null;
  /** Interface d'écoute (toutes par défaut) */
  host?: string;
  /** Port du poste (comptes, réglages…) lu à chaque appel : créé après ce serveur */
  stationPort?: () => StationPort | undefined;
  /**
   * Horaire annoncé republié par un compte (--server, ADR-0060) : kiosque et arènes des serveurs
   * distants actifs rediffusés, comme depuis l'écran et le MCP (docs/adr/0079 §9)
   */
  announced?: CommandContext['announced'];
  /** Ports déjà pris par BPM (serveurs distants des épreuves) */
  reserve?: { has(port: number): boolean; add(port: number): void; delete(port: number): void };
  /** Dossier de l'application web (dist/web par défaut, ADR-0060 lot 5) : tests et installations */
  webDir?: string;
  /** Adresse du poste montrée au DT (première adresse IPv4 du réseau local) */
  localAddress?: () => string;
  /**
   * Réglages de cette exécution seulement (`--server`, ADR-0060) : le serveur est allumé, sans
   * écrire station-server.json. Absent : les réglages enregistrés.
   */
  runOverride?: Partial<StationServerSettings>;
}

export interface StationServer {
  status(): StationServerStatus;
  /** Enregistre les réglages, puis démarre, redémarre ou arrête le serveur */
  update(patch: Partial<StationServerSettings>): Promise<StationServerStatus>;
  /** Applique les réglages enregistrés (démarrage de l'application) */
  apply(): Promise<StationServerStatus>;
  stop(): Promise<void>;
  /** Serveur démarré, arrêté ou déplacé (annonce mDNS) */
  onChange(listener: (status: StationServerStatus) => void): () => void;
  /** Postes clients connectés (confirmation de fermeture, #2483) */
  sessions(): ClientSessionInfo[];
}

interface Running {
  /** Port demandé dans les réglages (le port écouté peut être le suivant) */
  requested: number;
  port: number;
  useHttps: boolean;
  fingerprint?: string;
  sessions(): ClientSessionInfo[];
  close(): Promise<void>;
}

const isAddressInUse = (e: unknown): boolean =>
  (e as NodeJS.ErrnoException | null)?.code === 'EADDRINUSE';

export function createStationServer(opts: StationServerOptions): StationServer {
  const host = opts.host ?? '0.0.0.0';
  const reserve = opts.reserve ?? new Set<number>();
  const localAddress = opts.localAddress ?? localIPv4Address;
  const listeners = new Set<(status: StationServerStatus) => void>();
  let running: Running | null = null;
  let error: StationServerStatus['error'];
  // Démarrages et arrêts l'un après l'autre
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(job: () => Promise<T>): Promise<T> => {
    const next = queue.then(job, job);
    queue = next.catch(() => undefined);
    return next;
  };

  // Réglages enregistrés (station-server.json) : seuls ceux-ci sont écrits, jamais runOverride
  const saved = (): StationServerSettings => readStationServerSettings(opts.userDataDir());
  const settings = (): StationServerSettings =>
    opts.runOverride ? sanitizeStationServerSettings({ ...saved(), ...opts.runOverride }) : saved();

  const status = (): StationServerStatus => {
    const s = settings();
    if (!running) return { ...s, running: false, ...(error ? { error } : {}) };
    return {
      ...s,
      running: true,
      actualPort: running.port,
      url: `${running.useHttps ? 'https' : 'http'}://${host === '0.0.0.0' ? localAddress() : host}:${running.port}`,
      ...(running.fingerprint ? { fingerprint: running.fingerprint } : {}),
    };
  };

  const notify = () => {
    const current = status();
    for (const l of listeners) l(current);
  };

  async function listen(port: number, tls: { cert: string; key: string } | undefined) {
    const app = express();
    app.disable('x-powered-by');
    app.use(express.json({ limit: '10kb' }));
    const server = createHttpListener(app, tls);
    const io = new SocketIOServer(server, {
      maxHttpBufferSize: 1e6,
      // Origine vérifiée à la poignée de main (WebSocket n'est pas soumis au CORS navigateur)
      allowRequest: (req, callback) => {
        callback(null, isAllowedOrigin(req.headers.origin, req.headers.host));
      },
    });
    const loginGuard = new LoginGuard(msg => logger.warn(LogCategory.NETWORK, msg));
    const access = new StationApiAccess(opts.accounts);
    access.registerRoutes(app, {
      loginGuard,
      clientIp: req => normalizeIp(req.socket?.remoteAddress ?? 'unknown'),
      // Seul --server sert le changement du mot de passe initial (ADR-0060)
      initialPasswordChange: opts.runOverride !== undefined,
    });
    // Application web : seulement en --server (ADR-0060 lot 5) ; absente sans build web
    if (opts.runOverride !== undefined) {
      const webDir = opts.webDir ?? stationWebDir();
      if (webDir)
        registerStationWeb(app, {
          dir: webDir,
          accounts: () => (opts.accounts ?? stationAccounts)(),
        });
      else
        logger.warn(
          LogCategory.NETWORK,
          '[StationServer] Application web absente (build web manquant) : API seule'
        );
    }
    access.attach(
      io,
      {
        db: opts.db,
        emitChange: () => undefined,
        get station() {
          return opts.stationPort?.();
        },
        announced: opts.announced,
      },
      STATION_SOCKET_LIMITS,
      opts.runOverride !== undefined
    );
    const purge = setInterval(() => loginGuard.purge(Date.now()), 5 * 60_000);
    purge.unref?.();
    const close = () =>
      new Promise<void>(resolve => {
        clearInterval(purge);
        access.detach();
        void io.close(() => resolve());
      });
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          resolve();
        });
      });
    } catch (e) {
      await close();
      throw e;
    }
    return { close, sessions: () => access.sessions() };
  }

  async function start(s: StationServerSettings): Promise<void> {
    error = undefined;
    const first = await findFreePort(s.port, host, p => reserve.has(p));
    if (first === undefined) {
      error = 'port_in_use';
      return;
    }
    let candidate: number = first;
    let tls: { cert: string; key: string } | undefined;
    let fingerprint: string | undefined;
    if (s.useHttps) {
      try {
        const bundle = await ensureCert(opts.userDataDir());
        tls = { cert: bundle.cert, key: bundle.key };
        fingerprint = bundle.fingerprint;
      } catch (e) {
        logger.error(LogCategory.NETWORK, '[StationServer] Certificat TLS', toError(e));
        error = 'tls_cert_failed';
        return;
      }
    }
    for (let attempt = 0; ; attempt++) {
      try {
        const { close, sessions } = await listen(candidate, tls);
        reserve.add(candidate);
        running = {
          requested: s.port,
          port: candidate,
          useHttps: s.useHttps,
          fingerprint,
          close,
          sessions,
        };
        logger.info(
          LogCategory.NETWORK,
          `[StationServer] Mode serveur en marche sur le port ${candidate}`
        );
        return;
      } catch (e) {
        const next: number | undefined =
          isAddressInUse(e) && attempt < START_RETRIES
            ? await findFreePort(candidate + 1, host, p => reserve.has(p))
            : undefined;
        if (next === undefined) {
          logger.error(LogCategory.NETWORK, '[StationServer] Écoute impossible', toError(e));
          // Codes du catalogue (ADR-0009) : la cause est journalisée ci-dessus
          error = isAddressInUse(e) ? 'port_in_use' : 'internal';
          return;
        }
        candidate = next;
      }
    }
  }

  async function shutdown(): Promise<void> {
    if (!running) return;
    const { port, close } = running;
    running = null;
    reserve.delete(port);
    await close();
    logger.info(LogCategory.NETWORK, '[StationServer] Mode serveur arrêté');
  }

  /** État voulu par les réglages : démarré, redémarré (port, HTTPS) ou arrêté */
  async function reconcile(): Promise<StationServerStatus> {
    const s = settings();
    const same = running && running.useHttps === s.useHttps && running.requested === s.port;
    if (!s.enabled || !same) await shutdown();
    if (s.enabled && !running) await start(s);
    if (!s.enabled) error = undefined;
    notify();
    return status();
  }

  return {
    status,
    update: patch =>
      serial(() => {
        const next = sanitizeStationServerSettings({ ...saved(), ...patch });
        writeStationServerSettings(opts.userDataDir(), next);
        return reconcile();
      }),
    apply: () =>
      serial(async () => {
        // Option « au démarrage » : le mode serveur est activé à chaque lancement de l'application
        // --server (ADR-0060) : compte initial admin / admin si le poste n'a aucun compte
        if (opts.runOverride) {
          const accounts = opts.accounts?.() ?? stationAccounts();
          accounts?.ensureInitialAccount();
          if (accounts?.initialPasswordPending()) {
            logger.warn(LogCategory.NETWORK, `[StationServer] ${INITIAL_PASSWORD_WARNING}`);
          }
        }
        const s = saved();
        // Sous --server (runOverride) le serveur est déjà allumé : rien n'est écrit
        if (!opts.runOverride && s.startAtLaunch && !s.enabled) {
          writeStationServerSettings(opts.userDataDir(), { ...s, enabled: true });
        }
        return reconcile();
      }),
    stop: () =>
      serial(async () => {
        await shutdown();
        notify();
      }),
    sessions: () => running?.sessions() ?? [],
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
