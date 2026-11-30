/**
 * BPM - Escrime - Sondage des ports du serveur distant (#2423).
 * Le registre (remoteRegistry) ne connaît que les ports pris par BPM : un autre programme
 * (webpack serve, autre instance…) peut occuper le même port sur 127.0.0.1 ou ::1. Selon le
 * système, l'écoute sur 0.0.0.0 échoue alors (Linux : EADDRINUSE) ou réussit en laissant les
 * requêtes locales à l'autre programme (macOS). Le port est donc sondé sur l'interface choisie
 * et sur les adresses de boucle locale utilisées par les clients du poste.
 * Licensed under GPL-3.0
 */
import * as net from 'net';

/** Nombre maximal de ports successifs essayés avant d'abandonner. */
export const PORT_SCAN_LIMIT = 100;

/** Port de départ quand aucun n'est demandé. */
export const BASE_REMOTE_PORT = 8066;

/** Adresses de boucle locale sondées en plus de l'interface d'écoute. */
const LOOPBACK_HOSTS = ['127.0.0.1', '::1'];

/** Erreurs d'écoute qui signifient « port pris » (les autres : famille d'adresses absente…). */
const BUSY_CODES = new Set(['EADDRINUSE', 'EACCES']);

/** true si une écoute TCP sur host:port réussit (puis est refermée aussitôt). */
export function isPortFreeOn(port: number, host: string): Promise<boolean> {
  return new Promise(resolve => {
    const probe = net.createServer();
    probe.once('error', (err: NodeJS.ErrnoException) => {
      // Adresse non disponible sur ce poste (IPv6 absent…) : pas un conflit
      resolve(!BUSY_CODES.has(err.code ?? ''));
    });
    probe.listen({ port, host, exclusive: true }, () => {
      probe.close(() => resolve(true));
    });
  });
}

/** Port libre sur l'interface d'écoute et sur la boucle locale (IPv4 et IPv6). */
export async function isPortFree(port: number, host: string): Promise<boolean> {
  for (const h of new Set([host, ...LOOPBACK_HOSTS])) {
    if (!(await isPortFreeOn(port, h))) return false;
  }
  return true;
}

/**
 * Premier port libre à partir de `preferred` (ou 8066) : ni réservé par BPM, ni occupé sur
 * le poste. `undefined` si aucun dans PORT_SCAN_LIMIT ports.
 */
export async function findFreePort(
  preferred: number | undefined,
  host: string,
  isReserved: (port: number) => boolean
): Promise<number | undefined> {
  const start = preferred && preferred >= 1 && preferred <= 65535 ? preferred : BASE_REMOTE_PORT;
  for (let port = start; port < start + PORT_SCAN_LIMIT && port <= 65535; port++) {
    if (isReserved(port)) continue;
    if (await isPortFree(port, host)) return port;
  }
  return undefined;
}
