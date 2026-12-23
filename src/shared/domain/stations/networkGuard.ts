/**
 * Garde réseau du poste serveur `--server` (ADR-0080 points 2 et 3) : règle pure, sans Node ni
 * Express. L'adresse d'une requête est admise si elle est locale (boucle locale) ou dans le réseau
 * autorisé : sous-réseau saisi à l'assistant de premier démarrage (docs/adr/0099), sinon sous-réseaux
 * des interfaces privées actives au démarrage. Jamais « tout », jamais une adresse
 * publique.
 */

/** Adresse IPv4 mappée en IPv6 (`::ffff:a.b.c.d`) ramenée à l'IPv4 */
export function normalizeAddress(ip: string | undefined): string {
  if (!ip) return '';
  return ip.toLowerCase().startsWith('::ffff:') ? ip.slice(7) : ip.toLowerCase();
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

export function isLoopbackAddress(ip: string | undefined): boolean {
  const a = normalizeAddress(ip);
  if (a === '::1') return true;
  const n = ipv4ToInt(a);
  return n !== null && Math.floor(n / 2 ** 24) === 127;
}

/** Plages privées IPv4 : 10/8, 172.16/12, 192.168/16, lien local 169.254/16 */
export function isPrivateAddress(ip: string | undefined): boolean {
  const n = ipv4ToInt(normalizeAddress(ip));
  if (n === null) return false;
  const o1 = Math.floor(n / 2 ** 24);
  const o2 = Math.floor(n / 2 ** 16) % 256;
  return (
    o1 === 10 ||
    (o1 === 172 && o2 >= 16 && o2 <= 31) ||
    (o1 === 192 && o2 === 168) ||
    (o1 === 169 && o2 === 254)
  );
}

export interface Subnet {
  base: number;
  bits: number;
}

/** « a.b.c.d/n » (IPv4, n de 8 à 32) ; null si invalide */
export function parseSubnet(value: unknown): Subnet | null {
  if (typeof value !== 'string') return null;
  const m = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(value.trim());
  if (!m) return null;
  const base = ipv4ToInt(m[1]);
  const bits = Number(m[2]);
  if (base === null || bits < 8 || bits > 32) return null;
  const size = 2 ** (32 - bits);
  return { base: Math.floor(base / size) * size, bits };
}

/** Adresse comprise dans le sous-réseau (IPv4 ; IPv4 mappée en IPv6 ramenée à l'IPv4) */
export function subnetContains(ip: string, subnet: Subnet): boolean {
  return inSubnet(normalizeAddress(ip), subnet);
}

function inSubnet(ip: string, subnet: Subnet): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return false;
  const size = 2 ** (32 - subnet.bits);
  return Math.floor(n / size) * size === subnet.base;
}

/** Plage entièrement privée (première et dernière adresses) : jamais « tout », jamais publique */
export function isPrivateSubnet(subnet: Subnet): boolean {
  const dotted = (n: number): string =>
    [
      Math.floor(n / 2 ** 24) % 256,
      Math.floor(n / 2 ** 16) % 256,
      Math.floor(n / 2 ** 8) % 256,
      n % 256,
    ].join('.');
  const last = subnet.base + 2 ** (32 - subnet.bits) - 1;
  return isPrivateAddress(dotted(subnet.base)) && isPrivateAddress(dotted(last));
}

/** Sous-réseau d'une adresse et d'un masque IPv4 (interfaces actives) ; null si invalide ou non contigu */
export function subnetOf(address: string, netmask: string): Subnet | null {
  const a = ipv4ToInt(address);
  const m = ipv4ToInt(netmask);
  if (a === null || m === null) return null;
  let bits = 0;
  while (bits < 32 && Math.floor(m / 2 ** (31 - bits)) % 2 === 1) bits++;
  // Un masque contigu n'a plus aucun bit à 1 après le premier 0
  if (m % 2 ** (32 - bits) !== 0) return null;
  if (bits < 8) return null;
  const size = 2 ** (32 - bits);
  return { base: Math.floor(a / size) * size, bits };
}

/**
 * Requête admise : boucle locale toujours ; sinon dans l'un des sous-réseaux autorisés. Adresse
 * inconnue ou publique : refusée.
 */
export function isAddressAllowed(ip: string | undefined, subnets: readonly Subnet[]): boolean {
  if (isLoopbackAddress(ip)) return true;
  const a = normalizeAddress(ip);
  return subnets.some(s => inSubnet(a, s));
}
