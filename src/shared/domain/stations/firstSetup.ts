/**
 * Assistant de premier démarrage du serveur (docs/adr/0099) : validation et proposition du
 * sous-réseau autorisé. Règle pure, sans Node (docs/adr/0002).
 */
import {
  isLoopbackAddress,
  isPrivateAddress,
  parseSubnet,
  subnetContains,
  type Subnet,
} from './networkGuard';

export type SubnetProblem = 'invalid' | 'public' | 'excludes_client';

export type SubnetCheck = { ok: true; subnet: string } | { ok: false; problem: SubnetProblem };

const dotted = (n: number): string =>
  [
    Math.floor(n / 2 ** 24) % 256,
    Math.floor(n / 2 ** 16) % 256,
    Math.floor(n / 2 ** 8) % 256,
    n % 256,
  ].join('.');

/** « a.b.c.d/n » */
export function formatSubnet(s: Subnet): string {
  return `${dotted(s.base)}/${s.bits}`;
}

/**
 * Plage saisie à l'assistant : CIDR IPv4 de /8 à /32, entièrement privée (jamais « tout », jamais
 * publique), et qui contient l'adresse du navigateur qui la saisit (l'administrateur ne se verrouille
 * pas lui-même ; la boucle locale est toujours admise, donc la console du poste aussi).
 */
export function validateAllowedSubnet(
  value: unknown,
  clientAddress: string | undefined
): SubnetCheck {
  const subnet = parseSubnet(value);
  if (!subnet) return { ok: false, problem: 'invalid' };
  const last = subnet.base + 2 ** (32 - subnet.bits) - 1;
  if (!isPrivateAddress(dotted(subnet.base)) || !isPrivateAddress(dotted(last))) {
    return { ok: false, problem: 'public' };
  }
  if (!isLoopbackAddress(clientAddress) && !subnetContains(clientAddress ?? '', subnet)) {
    return { ok: false, problem: 'excludes_client' };
  }
  return { ok: true, subnet: formatSubnet(subnet) };
}

/** Plages proposées : sous-réseaux des interfaces privées actives, sans doublon */
export function proposeSubnets(lan: readonly Subnet[]): string[] {
  return [...new Set(lan.map(formatSubnet))];
}
