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
import net from 'net';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import type { DatabaseManager } from '../../database';
import { ensureCert } from '../certManager';
import { LoginGuard } from '../remote/auth';
import {
  normalizeIp,
  localIPv4Address,
  activeLanInterfaces,
  type LanInterface,
} from '../remote/network';
import { setupSubnet, onStationSetupChanged } from './stationSetup';
import { isAddressAllowed, type Subnet } from '../../shared/domain/stations/networkGuard';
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
/** Boucle locale : seule interface où `--server-http` sert du HTTP (ADR-0080 point 3) */
export const LOOPBACK_HOST = '127.0.0.1';
/** Verrou de connexion de `--server` : 5 échecs, 15 minutes (ADR-0080 réponse 4) */
export const SERVER_LOCKOUT_MS = 15 * 60_000;

/** Intergiciel du réseau autorisé : 403 `permission_denied` hors du réseau, jeton ou non (ADR-0080) */
export function networkGate(
  subnets: readonly Subnet[] | (() => readonly Subnet[]),
  addressOf: (req: { socket?: { remoteAddress?: string } }) => string | undefined = req =>
    req.socket?.remoteAddress
): (
  req: { socket?: { remoteAddress?: string } },
  res: { status(code: number): { json(body: unknown): unknown } },
  next: () => void
) => void {
  return (req, res, next) => {
    if (isAddressAllowed(addressOf(req), typeof subnets === 'function' ? subnets() : subnets))
      return next();
    res.status(403).json({ success: false, error: 'permission_denied' });
  };
}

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

/** Image Raspberry Pi (docs/adr/0075 § 5) : aucun mot de passe par défaut, donc aucune indication */
export const IMAGE_PASSWORD_WARNING = 'Compte admin : mot de passe à changer.';

/**
 * Démarrage de `--server` (ADR-0060) : écrit la ligne sur la sortie standard, ou l'erreur sur la
 * sortie d'erreur, et rend le code de sortie du process.
 */
export async function startStationForRun(
  apply: () => Promise<StationServerStatus>,
  out: (line: string) => void,
  err: (line: string) => void,
  /** Compte initial encore à changer : avertissement sur la sortie standard (ADR-0060) */
  initialPasswordPending: () => boolean = () => false,
  /** Texte de l'avertissement : celui de l'image Raspberry Pi quand le poste en est une */
  warning: string = INITIAL_PASSWORD_WARNING
): Promise<0 | 1> {
  const report = stationStartupReport(await apply());
  if (report.code !== 0) {
    err(report.line);
    return report.code;
  }
  out(`${report.line}\n`);
  if (initialPasswordPending()) out(`${warning}\n`);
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
  /** Interfaces privées actives (réseau autorisé et écoute de --server) ; tests */
  lanInterfaces?: () => LanInterface[];
  /** Adresse de l'appelant d'un socket ; tests */
  remoteAddressOf?: (socket: { remoteAddress?: string }) => string | undefined;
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
  /** Interface écoutée */
  host: string;
  port: number;
  useHttps: boolean;
  fingerprint?: string;
  sessions(): ClientSessionInfo[];
  close(): Promise<void>;
}

const isAddressInUse = (e: unknown): boolean =>
  (e as NodeJS.ErrnoException | null)?.code === 'EADDRINUSE';

export function createStationServer(opts: StationServerOptions): StationServer {
  const lanInterfaces = opts.lanInterfaces ?? activeLanInterfaces;
  const configuredHost = opts.host ?? '0.0.0.0';
  /** `--server-http` : HTTP seulement sur la boucle locale (ADR-0080 point 3) */
  const hostFor = (s: StationServerSettings): string =>
    opts.runOverride !== undefined && !s.useHttps ? LOOPBACK_HOST : configuredHost;
  /**
   * Interfaces d'écoute. --server en HTTPS : la boucle locale et les interfaces privées actives,
   * jamais une adresse publique (ADR-0080 point 2) ; un hôte imposé (tests) : lui seul.
   */
  const hostsFor = (s: StationServerSettings): string[] => {
    const first = hostFor(s);
    if (opts.runOverride === undefined || !s.useHttps || opts.host !== undefined) return [first];
    return [LOOPBACK_HOST, ...lanInterfaces().map(i => i.address)];
  };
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
      url: `${running.useHttps ? 'https' : 'http'}://${running.host === '0.0.0.0' ? localAddress() : running.host}:${running.port}`,
      ...(running.fingerprint ? { fingerprint: running.fingerprint } : {}),
    };
  };

  const notify = () => {
    const current = status();
    for (const l of listeners) l(current);
  };

  async function listen(
    port: number,
    hosts: string[],
    tls: { cert: string; key: string } | undefined
  ) {
    const app = express();
    app.disable('x-powered-by');
    // --server : toute requête hors du réseau autorisé est refusée, même avec un jeton valide
    // (ADR-0080 point 2) ; hors --server, le serveur du poste reste inchangé (ADR-0029)
    const guarded = opts.runOverride !== undefined;
    // Interfaces privées actives au démarrage : repli ; jamais « tout » (ADR-0080 point 2)
    const lanSubnets: Subnet[] = guarded ? lanInterfaces().map(i => i.subnet) : [];
    // Plage de l'assistant (ADR-0099), relue à chaque connexion et requête ; sinon le repli
    const subnets = (): readonly Subnet[] => {
      const chosen = guarded ? setupSubnet(opts.userDataDir()) : null;
      return chosen ? [chosen] : lanSubnets;
    };
    const addressOf = (req: { socket?: { remoteAddress?: string } }) =>
      (opts.remoteAddressOf ?? ((s: { remoteAddress?: string }) => s.remoteAddress))(
        req.socket ?? {}
      );
    if (guarded) app.use(networkGate(subnets, addressOf));
    const server = createHttpListener(app, tls);
    const openSockets = new Set<net.Socket>();
    // Refus dès la connexion TCP : aucune réponse à une adresse hors du réseau autorisé (ADR-0080)
    if (guarded) {
      server.on('connection', socket => {
        if (!isAddressAllowed(addressOf({ socket }), subnets())) {
          socket.destroy();
          return;
        }
        openSockets.add(socket);
        socket.once('close', () => openSockets.delete(socket));
      });
    }
    const io = new SocketIOServer(server, {
      maxHttpBufferSize: 1e6,
      // Origine vérifiée à la poignée de main (WebSocket n'est pas soumis au CORS navigateur)
      allowRequest: (req, callback) => {
        if (guarded && !isAddressAllowed(addressOf(req), subnets())) {
          return callback(null, false);
        }
        callback(null, isAllowedOrigin(req.headers.origin, req.headers.host));
      },
    });
    // --server : 5 échecs puis 15 minutes de verrou, par compte et adresse (ADR-0080 point 4)
    const loginGuard = new LoginGuard(
      msg => logger.warn(LogCategory.NETWORK, msg),
      guarded ? SERVER_LOCKOUT_MS : undefined
    );
    const access = new StationApiAccess(opts.accounts);
    // Envoi HTTP des gros fichiers : `--server` seulement, après le réseau autorisé et AVANT tout
    // analyseur de corps, pour que le jeton soit vérifié sans lire le corps (docs/adr/0110 § 1)
    if (opts.runOverride !== undefined) {
      access.registerUpload(
        app,
        {
          db: opts.db,
          emitChange: () => undefined,
          get station() {
            return opts.stationPort?.();
          },
          announced: opts.announced,
        },
        path.dirname(opts.db.getPath()),
        opts.remoteAddressOf
          ? address => opts.remoteAddressOf?.({ remoteAddress: address })
          : undefined
      );
    }
    app.use(express.json({ limit: '10kb' }));
    access.registerRoutes(app, {
      loginGuard,
      clientIp: req => normalizeIp(req.socket?.remoteAddress ?? 'unknown'),
      // Seul --server sert le changement du mot de passe initial (ADR-0060)
      initialPasswordChange: opts.runOverride !== undefined,
      lockByAccount: guarded,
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
      opts.runOverride !== undefined,
      opts.remoteAddressOf
        ? address => opts.remoteAddressOf?.({ remoteAddress: address })
        : undefined
    );
    const purge = setInterval(() => loginGuard.purge(Date.now()), 5 * 60_000);
    purge.unref?.();
    // Interfaces supplémentaires : leurs connexions passent au même serveur HTTP(S)
    const extras: net.Server[] = [];
    // Plage écrite par l'assistant : les connexions ouvertes hors de la nouvelle plage sont fermées
    // sans redémarrage (ADR-0099 § 5)
    const offSetup = guarded
      ? onStationSetupChanged(() => {
          for (const socket of [...openSockets]) {
            if (!isAddressAllowed(addressOf({ socket }), subnets())) socket.destroy();
          }
        })
      : () => undefined;
    const close = () =>
      new Promise<void>(resolve => {
        offSetup();
        clearInterval(purge);
        access.detach();
        for (const e of extras) e.close();
        void io.close(() => resolve());
      });
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, hosts[0], () => {
          server.off('error', reject);
          resolve();
        });
      });
      for (const extraHost of hosts.slice(1)) {
        const extra = net.createServer(socket => server.emit('connection', socket));
        extras.push(extra);
        await new Promise<void>((resolve, reject) => {
          extra.once('error', reject);
          extra.listen(port, extraHost, () => {
            extra.off('error', reject);
            resolve();
          });
        });
      }
    } catch (e) {
      await close();
      throw e;
    }
    return { close, sessions: () => access.sessions() };
  }

  async function start(s: StationServerSettings): Promise<void> {
    error = undefined;
    const hosts = hostsFor(s);
    const host = hosts[0];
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
        const { close, sessions } = await listen(candidate, hosts, tls);
        reserve.add(candidate);
        running = {
          requested: s.port,
          port: candidate,
          useHttps: s.useHttps,
          // Adresse annoncée : la première interface du réseau local, sinon la boucle locale
          host: hosts.find(h => h !== LOOPBACK_HOST) ?? host,
          fingerprint,
          close,
          sessions,
        };
        logger.info(
          LogCategory.NETWORK,
          `[StationServer] Mode serveur en marche sur le port ${candidate}` +
            (opts.runOverride !== undefined
              ? ` (--server : écoute ${hosts.join(', ')}, ${s.useHttps ? 'HTTPS' : 'HTTP'}, accès : boucle locale et réseau autorisé — plage de l'assistant, sinon réseaux privés des interfaces actives)`
              : '')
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
          // Image Raspberry Pi (ADR-0075 § 1, 5) : le paquet crée `admin`, jamais le moteur
          // (pas de admin / admin) ; l'avertissement du journal est celui de l'image
          const image = process.env.BPM_ESCRIME_IMAGE === '1';
          if (!image) accounts?.ensureInitialAccount();
          if (accounts?.initialPasswordPending()) {
            logger.warn(
              LogCategory.NETWORK,
              `[StationServer] ${image ? IMAGE_PASSWORD_WARNING : INITIAL_PASSWORD_WARNING}`
            );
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
