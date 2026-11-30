/**
 * BPM - Escrime - Annonce mDNS du poste serveur (#1982, docs/adr/0029, lot 6)
 * Chaque serveur distant d'épreuve en marche est annoncé `_bpm-escrime._tcp` sur le réseau de
 * la salle : le poste client le trouve sans saisir d'adresse (listLanServers). L'annonce ne
 * porte que le nom de la machine, le port et le protocole : ni épreuve, ni tireur, ni compte.
 * La connexion reste celle du lot 4 : empreinte du certificat confirmée, compte, mot de passe.
 * Licensed under GPL-3.0
 */
import os from 'os';
import net from 'net';
import { Bonjour, type Service } from 'bonjour-service';
import { logger, LogCategory, toError } from '../../shared/services/logger';

/** Type DNS-SD : `_bpm-escrime._tcp` */
export const LAN_SERVICE_TYPE = 'bpm-escrime';
const DISCOVERY_MS = 2500;

export interface LanEndpoint {
  port: number;
  secure: boolean;
}

/** Poste serveur trouvé sur le réseau */
export interface LanServer {
  name: string;
  url: string;
  secure: boolean;
}

/** Ce qu'utilise l'annonceur de bonjour-service (remplaçable par les tests) */
export interface MdnsBackend {
  publish(config: {
    name: string;
    type: string;
    port: number;
    txt: Record<string, string>;
  }): Pick<Service, 'stop'>;
  find(
    config: { type: string },
    onUp: (service: Pick<Service, 'name' | 'port' | 'addresses' | 'referer' | 'txt'>) => void
  ): { stop(): void };
  destroy(): void;
}

/** Serveurs à annoncer : ceux des épreuves en marche, jamais celui de l'entraînement */
export function announcedEndpoints(
  servers: Iterable<[string, { port: number; useHttps: boolean }]>,
  trainingId: string
): LanEndpoint[] {
  return [...servers]
    .filter(([id]) => id !== trainingId)
    .map(([, entry]) => ({ port: entry.port, secure: entry.useHttps }));
}

export interface LanAnnouncer {
  /** Annonce exactement ces serveurs (ports) ; retire les autres */
  sync(endpoints: LanEndpoint[]): void;
  /** Postes serveurs annoncés sur le réseau, après une courte écoute */
  discover(ms?: number): Promise<LanServer[]>;
  destroy(): void;
}

/** Adresse IPv4 joignable d'un service trouvé (sinon l'expéditeur de la réponse) */
function addressOf(service: {
  addresses?: string[];
  referer?: { address: string };
}): string | null {
  const v4 = (service.addresses ?? []).find(a => net.isIPv4(a) && !a.startsWith('169.254.'));
  if (v4) return v4;
  const from = service.referer?.address;
  return from && net.isIPv4(from) ? from : null;
}

export function createLanAnnouncer(
  opts: { backend?: () => MdnsBackend; hostname?: () => string } = {}
): LanAnnouncer {
  const makeBackend = opts.backend ?? (() => new Bonjour() as unknown as MdnsBackend);
  const hostname = opts.hostname ?? (() => os.hostname());
  let backend: MdnsBackend | null = null;
  const published = new Map<number, Pick<Service, 'stop'>>();

  const get = (): MdnsBackend => (backend ??= makeBackend());

  const unpublish = (port: number) => {
    const service = published.get(port);
    published.delete(port);
    try {
      service?.stop();
    } catch (e) {
      logger.warn(LogCategory.NETWORK, '[mDNS] Retrait de l’annonce échoué', toError(e));
    }
  };

  return {
    sync(endpoints) {
      const wanted = new Map(endpoints.map(e => [e.port, e]));
      for (const port of [...published.keys()]) if (!wanted.has(port)) unpublish(port);
      for (const endpoint of wanted.values()) {
        if (published.has(endpoint.port)) continue;
        try {
          const service = get().publish({
            // Nom unique sur le réseau : machine et port
            name: `BPM - Escrime · ${hostname()} · ${endpoint.port}`,
            type: LAN_SERVICE_TYPE,
            port: endpoint.port,
            txt: { proto: endpoint.secure ? 'https' : 'http', v: '1' },
          });
          published.set(endpoint.port, service);
        } catch (e) {
          // Annonce impossible (multicast bloqué) : la saisie de l'adresse reste possible
          logger.warn(LogCategory.NETWORK, '[mDNS] Annonce impossible', toError(e));
        }
      }
    },

    discover(ms = DISCOVERY_MS) {
      return new Promise(resolve => {
        const found = new Map<string, LanServer>();
        let browser: { stop(): void } | null = null;
        try {
          browser = get().find({ type: LAN_SERVICE_TYPE }, service => {
            const address = addressOf(service);
            if (!address || !service.port) return;
            const secure = (service.txt as { proto?: string } | undefined)?.proto !== 'http';
            const url = `${secure ? 'https' : 'http'}://${address}:${service.port}`;
            found.set(url, { name: service.name, url, secure });
          });
        } catch (e) {
          logger.warn(LogCategory.NETWORK, '[mDNS] Recherche impossible', toError(e));
          return resolve([]);
        }
        setTimeout(() => {
          browser?.stop();
          resolve([...found.values()].sort((a, b) => a.name.localeCompare(b.name)));
        }, ms);
      });
    },

    destroy() {
      for (const port of [...published.keys()]) unpublish(port);
      try {
        backend?.destroy();
      } catch {
        /* socket multicast déjà fermé */
      }
      backend = null;
    },
  };
}
