/**
 * BPM - Escrime - Helpers réseau du serveur distant (CORS, IP, routes de login)
 * (extraits de remoteScoreServer.ts, #1065).
 * Licensed under GPL-3.0
 */
import os from 'os';
import { isPrivateAddress, subnetOf, type Subnet } from '../../shared/domain/stations/networkGuard';

/** Longueur minimale des mots de passe d'arène et d'appel. */
export const PASSWORD_MIN_LENGTH = 8;

/**
 * Vérifie qu'une origine HTTP appartient au réseau local (localhost + plages LAN privées).
 * Centralise la logique CORS partagée entre Socket.IO et le middleware Express.
 */
export function isLocalNetworkOrigin(origin: string | null | undefined): boolean {
  if (!origin) return false;
  try {
    const h = new URL(origin).hostname;
    return (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '::1' ||
      /^10\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      /^192\.168\./.test(h)
    );
  } catch {
    // Origine invalide / non analysable : refuser
    return false;
  }
}

/** Retire le préfixe IPv4-mappé (::ffff:) ; 'unknown' si absente. */
export function normalizeIp(ip: string | undefined): string {
  if (!ip) return 'unknown';
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip;
}

export function isLoopbackAddress(addr: string | undefined): boolean {
  const ip = normalizeIp(addr);
  return ip === '127.0.0.1' || ip === '::1';
}

/** Routes de connexion : corps JSON limité à 4 Ko (anti brute-force volumineux). */
export function isLoginPath(path: string): boolean {
  return (
    path === '/api/checkin/login' ||
    path === '/api/trainer/login' ||
    path === '/api/dt/login' ||
    path === '/api/jury/login' ||
    path.startsWith('/api/auth/login/')
  );
}

/** Adresse IPv4 LAN de la machine (adaptateurs virtuels ignorés, LAN privé préféré). */
export function localIPv4Address(): string {
  const interfaces = os.networkInterfaces();
  // Adaptateurs virtuels courants sur Windows (Hyper-V, WSL, VirtualBox, VMware…)
  const VIRTUAL_KEYWORDS = [
    'virtual',
    'hyper-v',
    'vmware',
    'virtualbox',
    'vethernet',
    'loopback adapter',
    'pseudo',
    'teredo',
    'isatap',
  ];
  const candidates: string[] = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    const nameLower = name.toLowerCase();
    if (VIRTUAL_KEYWORDS.some(kw => nameLower.includes(kw))) continue;
    for (const iface of addrs || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        candidates.push(iface.address);
      }
    }
  }

  // Préférer une adresse LAN classique (192.168.x.x, 10.x.x.x, 172.16-31.x.x)
  const preferred = candidates.find(
    ip => ip.startsWith('192.168.') || ip.startsWith('10.') || /^172\.(1[6-9]|2\d|3[01])\./.test(ip)
  );
  return preferred ?? candidates[0] ?? 'localhost';
}

/** Interface IPv4 privée active : son adresse et son sous-réseau */
export interface LanInterface {
  address: string;
  subnet: Subnet;
}

/**
 * Interfaces IPv4 **privées** actives (hors boucle locale), pour le réseau autorisé et les
 * interfaces d'écoute de `--server` (ADR-0080 point 2) : jamais une interface à adresse publique.
 */
export function activeLanInterfaces(): LanInterface[] {
  const out: LanInterface[] = [];
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family !== 'IPv4' || a.internal || !isPrivateAddress(a.address)) continue;
      const subnet = subnetOf(a.address, a.netmask);
      if (subnet && !out.some(o => o.address === a.address))
        out.push({ address: a.address, subnet });
    }
  }
  return out;
}
