/**
 * BPM - Escrime - Poste client : connexion à un poste serveur (#1982, docs/adr/0029, lot 4)
 * Le processus principal relaie les opérations d'épreuve vers le `/api` du serveur ; l'écran
 * garde IpcClient. Connexion par identifiant et mot de passe (jamais retenu), jeton en mémoire
 * du main seulement. HTTPS : certificat auto-signé épinglé par son empreinte SHA-256, confirmée
 * à la première connexion puis retenue par adresse (<userData>/client-connection.json) ; une
 * empreinte différente est refusée. HTTP : accepté hors boucle locale après avertissement.
 * Licensed under GPL-3.0
 */
import fs from 'fs';
import path from 'path';
import net from 'net';
import tls from 'tls';
import http from 'http';
import https from 'https';
import { randomBytes } from 'crypto';
import { io, type Socket } from 'socket.io-client';
import type { ApiEnvelope } from '../../shared/api/client';
import { WS_API_EVENTS, WS_API_NAMESPACE } from '../../shared/api/client';
import { CommandError } from '../engine/commands/context';
import type { LanServer } from '../mdns/lanAnnouncer';

const FILE = 'client-connection.json';
const TIMEOUT_MS = 8000;
const LOGIN_PATH = '/api/station/login';

export type ClientStatus = 'disconnected' | 'connected' | 'reconnecting';

/** État montré par l'écran (bandeau du mode client) ; jamais le jeton ni le mot de passe */
export interface ClientConnectionState {
  status: ClientStatus;
  url?: string;
  login?: string;
  /** Connexion HTTP hors boucle locale : mot de passe et données en clair */
  insecure?: boolean;
  /** Raison d'une déconnexion par le serveur (compte supprimé, mot de passe changé) */
  closedByServer?: boolean;
}

export interface ServerCertificate {
  url: string;
  secure: boolean;
  loopback: boolean;
  /** Empreinte SHA-256 du certificat (HTTPS) */
  fingerprint: string | null;
  /** Empreinte retenue pour cette adresse : absente, identique ou différente */
  pinned: 'none' | 'match' | 'mismatch';
  /** Dernière adresse utilisée (préremplie par l'écran) */
  lastUrl?: string;
}

export interface ConnectInput {
  url: string;
  login: string;
  password: string;
  /** Empreinte confirmée par l'opérateur (première connexion en HTTPS) */
  confirmFingerprint?: string;
  /** Avertissement HTTP accepté (hors boucle locale) */
  acceptInsecure?: boolean;
}

/** Relais des opérations d'épreuve vers le serveur (ipcAdapter) */
export interface ClientRelay {
  invoke(name: string, input: unknown): Promise<ApiEnvelope>;
  subscribe(name: string, input: unknown, onEvent: (event: unknown) => void): Promise<() => void>;
}

export interface ClientConnection {
  certificate(url: string): Promise<ServerCertificate>;
  connect(input: ConnectInput): Promise<ClientConnectionState>;
  disconnect(): void;
  state(): ClientConnectionState;
  onChange(listener: (state: ClientConnectionState) => void): () => void;
  /** Relais actif, sinon null (poste seul) */
  relay(): ClientRelay | null;
  /** Postes serveurs annoncés sur le réseau (mDNS, lot 6) ; vide sans annonceur */
  discover(): Promise<LanServer[]>;
}

interface StoredFile {
  lastUrl?: string;
  /** Empreinte retenue par origine (https://hôte:port) */
  pins?: Record<string, string>;
}

function readFile(dir: string): StoredFile {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8')) as StoredFile;
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function writeFile(dir: string, data: StoredFile): void {
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, FILE);
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, target);
}

/** Origine http(s)://hôte:port de l'adresse saisie ; refus de tout autre schéma */
export function serverOrigin(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim().includes('://') ? raw.trim() : `https://${raw.trim()}`);
  } catch {
    throw new CommandError('invalid_input', 'Adresse du serveur invalide');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new CommandError('invalid_input', 'Adresse du serveur : http ou https seulement');
  }
  if (url.username || url.password) {
    throw new CommandError('invalid_input', 'Adresse du serveur sans identifiants');
  }
  return new URL(url.origin);
}

export function isLoopbackHost(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return h === 'localhost' || h === '::1' || /^127\./.test(h);
}

const portOf = (url: URL) => Number(url.port || (url.protocol === 'https:' ? 443 : 80));

/** Certificat présenté par le serveur (sans le vérifier : il est auto-signé) */
function peerCertificate(url: URL): Promise<{ fingerprint: string; pem: string }> {
  return new Promise((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const socket = tls.connect({
      host,
      port: portOf(url),
      // Sonde de confiance à la première utilisation (docs/adr/0029) : on lit seulement le
      // certificat auto-signé, rien n'est envoyé sur cette connexion. L'opérateur compare
      // l'empreinte avec celle du poste serveur ; la vraie connexion l'épingle (pinnedTls).
      // Alerte CodeQL js/disabling-certificate-validation classée « won't fix » (#2455).
      rejectUnauthorized: false,
      ...(net.isIP(host) ? {} : { servername: host }),
      timeout: TIMEOUT_MS,
    });
    const fail = () => {
      socket.destroy();
      reject(new CommandError('unavailable', 'Serveur injoignable'));
    };
    socket.once('timeout', fail);
    socket.once('error', fail);
    socket.once('secureConnect', () => {
      const cert = socket.getPeerCertificate(true);
      socket.end();
      if (!cert?.raw || !cert.fingerprint256) return fail();
      const b64 = cert.raw.toString('base64').replace(/(.{64})/g, '$1\n');
      resolve({
        fingerprint: cert.fingerprint256,
        pem: `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`,
      });
    });
  });
}

/** Options TLS épinglées : seul le certificat de cette empreinte est accepté */
export function pinnedTls(pem: string, fingerprint: string) {
  return {
    ca: pem,
    rejectUnauthorized: true,
    // Nom d'hôte ignoré (certificat auto-signé du poste) : l'empreinte fait foi
    checkServerIdentity: (_host: string, cert: { fingerprint256?: string }) =>
      cert.fingerprint256 === fingerprint
        ? undefined
        : new Error('Empreinte du certificat différente'),
  };
}

const parseJson = (data: string): LoginReply['body'] => {
  try {
    return JSON.parse(data) as LoginReply['body'];
  } catch {
    return null;
  }
};

interface LoginReply {
  status: number;
  body: { token?: string; account?: { login?: string } } | null;
}

function postLogin(
  url: URL,
  login: string,
  password: string,
  tlsOptions: object
): Promise<LoginReply> {
  const body = JSON.stringify({ login, password });
  const target = new URL(LOGIN_PATH, url);
  const lib = target.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(
      target,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) },
        timeout: TIMEOUT_MS,
        ...(target.protocol === 'https:' ? tlsOptions : {}),
      },
      res => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', chunk => {
          if (data.length < 65536) data += chunk;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, body: parseJson(data) });
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', () => reject(new CommandError('unavailable', 'Serveur injoignable')));
    req.end(body);
  });
}

export function createClientConnection(opts: {
  userDataDir: () => string;
  /** Fabrique du socket (tests) */
  connectSocket?: typeof io;
  /** Découverte mDNS des postes serveurs (main.ts) */
  discover?: () => Promise<LanServer[]>;
}): ClientConnection {
  const connectSocket = opts.connectSocket ?? io;
  const listeners = new Set<(state: ClientConnectionState) => void>();
  let current: ClientConnectionState = { status: 'disconnected' };
  let socket: Socket | null = null;
  /** Abonnements relayés : rouverts après une reconnexion */
  const subs = new Map<string, { name: string; input: unknown; onEvent: (e: unknown) => void }>();
  /**
   * Abonnements identiques (même opération, même entrée) partagés : un seul sur le serveur, ses
   * événements remis à chaque abonné de l'écran (#2727). L'écran d'une épreuve en ouvre une
   * quinzaine, tous `onCompetitionEvents { competitionId }`, sur un seul socket borné.
   */
  const shared = new Map<
    string,
    { id: string; listeners: Set<(e: unknown) => void>; ready: Promise<void> }
  >();

  const setState = (next: ClientConnectionState) => {
    current = next;
    for (const l of listeners) l({ ...next });
  };

  const close = (closedByServer = false) => {
    socket?.removeAllListeners();
    socket?.disconnect();
    socket = null;
    subs.clear();
    shared.clear();
    setState({ status: 'disconnected', ...(closedByServer ? { closedByServer: true } : {}) });
  };

  const certificate = async (raw: string): Promise<ServerCertificate> => {
    const url = serverOrigin(raw);
    const stored = readFile(opts.userDataDir());
    const base = {
      url: url.origin,
      secure: url.protocol === 'https:',
      loopback: isLoopbackHost(url.hostname),
      ...(stored.lastUrl ? { lastUrl: stored.lastUrl } : {}),
    };
    if (url.protocol !== 'https:') return { ...base, fingerprint: null, pinned: 'none' };
    const { fingerprint } = await peerCertificate(url);
    const pin = stored.pins?.[url.origin];
    return {
      ...base,
      fingerprint,
      pinned: !pin ? 'none' : pin === fingerprint ? 'match' : 'mismatch',
    };
  };

  const emitWithAck = <T>(event: string, ...args: unknown[]): Promise<T> =>
    new Promise((resolve, reject) => {
      if (!socket) return reject(new CommandError('unavailable', 'Non connecté au serveur'));
      socket
        .timeout(15000)
        .emit(event, ...args, (err: Error | null, reply: T) =>
          err ? reject(err) : resolve(reply)
        );
    });

  const relay: ClientRelay = {
    async invoke(name, input) {
      try {
        return await emitWithAck<ApiEnvelope>(WS_API_EVENTS.invoke, name, input);
      } catch {
        return {
          ok: false,
          error: { code: 'unavailable', message: 'Serveur injoignable : opération non envoyée' },
        };
      }
    },
    async subscribe(name, input, onEvent) {
      const key = `${name}\u0000${JSON.stringify(input ?? null)}`;
      let entry = shared.get(key);
      if (!entry) {
        const id = randomBytes(8).toString('hex');
        const listeners = new Set<(e: unknown) => void>();
        const ready = emitWithAck<ApiEnvelope<null>>(WS_API_EVENTS.subscribe, id, name, input).then(
          reply => {
            if (!reply.ok) throw new CommandError(reply.error.code as never, reply.error.message);
            // Dernier abonné parti pendant l'ouverture : rien à garder
            if (shared.get(key)?.id !== id) return;
            subs.set(id, { name, input, onEvent: e => listeners.forEach(l => l(e)) });
          }
        );
        const created = { id, listeners, ready };
        entry = created;
        shared.set(key, created);
        ready.catch(() => {
          if (shared.get(key) === created) shared.delete(key);
        });
      }
      const current = entry;
      // Abonné propre à cet appel, même si l'écran passe deux fois la même fonction
      const listener = (e: unknown) => onEvent(e);
      current.listeners.add(listener);
      try {
        await current.ready;
      } catch (e) {
        current.listeners.delete(listener);
        throw e;
      }
      return () => {
        if (!current.listeners.delete(listener) || current.listeners.size > 0) return;
        if (shared.get(key) !== current) return;
        shared.delete(key);
        subs.delete(current.id);
        socket?.emit(WS_API_EVENTS.unsubscribe, current.id);
      };
    },
  };

  return {
    certificate,

    async connect(input) {
      const url = serverOrigin(input.url);
      const loopback = isLoopbackHost(url.hostname);
      const insecure = url.protocol === 'http:' && !loopback;
      if (insecure && !input.acceptInsecure) {
        throw new CommandError(
          'insecure_not_accepted',
          'Connexion HTTP : mot de passe et données en clair, à accepter explicitement'
        );
      }
      const dir = opts.userDataDir();
      const stored = readFile(dir);
      let tlsOptions: object = {};
      let fingerprint: string | null = null;
      if (url.protocol === 'https:') {
        const peer = await peerCertificate(url);
        fingerprint = peer.fingerprint;
        const pin = stored.pins?.[url.origin];
        if (pin && pin !== fingerprint) {
          throw new CommandError(
            'certificate_mismatch',
            'Le certificat du serveur a changé : connexion refusée'
          );
        }
        if (!pin && input.confirmFingerprint !== fingerprint) {
          throw new CommandError(
            'certificate_not_confirmed',
            'Empreinte du certificat à confirmer avec celle du poste serveur',
            { fingerprint }
          );
        }
        tlsOptions = pinnedTls(peer.pem, fingerprint);
      }

      const reply = await postLogin(url, input.login, input.password, tlsOptions);
      if (reply.status === 401) {
        throw new CommandError('invalid_credentials', 'Identifiant ou mot de passe incorrect');
      }
      if (reply.status === 403) {
        throw new CommandError('permission_denied', 'Aucun compte sur ce serveur');
      }
      if (reply.status === 429) {
        throw new CommandError('permission_denied', 'Trop de tentatives : réessayer plus tard');
      }
      const token = reply.body?.token;
      if (reply.status !== 200 || typeof token !== 'string') {
        throw new CommandError('unavailable', 'Réponse inattendue du serveur');
      }

      close();
      const next = connectSocket(`${url.origin}${WS_API_NAMESPACE}`, {
        transports: ['websocket'],
        auth: { token },
        reconnection: true,
        ...tlsOptions,
      });
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          next.disconnect();
          reject(new CommandError('unavailable', 'Serveur injoignable'));
        }, TIMEOUT_MS);
        next.once('connect', () => {
          clearTimeout(timer);
          resolve();
        });
        next.once('connect_error', () => {
          clearTimeout(timer);
          next.disconnect();
          reject(new CommandError('unavailable', 'Connexion au serveur refusée'));
        });
      });

      socket = next;
      const connected: ClientConnectionState = {
        status: 'connected',
        url: url.origin,
        login: reply.body?.account?.login ?? input.login,
        ...(insecure ? { insecure: true } : {}),
      };
      next.on(WS_API_EVENTS.event, (id: string, event: unknown) => subs.get(id)?.onEvent(event));
      next.on('disconnect', reason => {
        // Le serveur a fermé la session (compte supprimé, mot de passe changé) : pas de reprise
        if (reason === 'io server disconnect') return close(true);
        setState({ ...connected, status: 'reconnecting' });
      });
      next.on('connect', () => {
        for (const [id, s] of subs) next.emit(WS_API_EVENTS.subscribe, id, s.name, s.input);
        setState(connected);
      });
      // Jeton refusé à la reconnexion (session fermée pendant la coupure)
      next.on('connect_error', err => {
        if (err.message === 'auth_required') close(true);
      });

      writeFile(dir, {
        ...stored,
        lastUrl: url.origin,
        ...(fingerprint ? { pins: { ...stored.pins, [url.origin]: fingerprint } } : {}),
      });
      setState(connected);
      return { ...connected };
    },

    disconnect: () => close(),
    state: () => ({ ...current }),
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    relay: () => (socket && current.status !== 'disconnected' ? relay : null),
    discover: () => opts.discover?.() ?? Promise.resolve([]),
  };
}
