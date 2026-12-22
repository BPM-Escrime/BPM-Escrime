/**
 * ADR-0080 points 2 et 3 : garde réseau de `--server`. Boucle locale et réseau local admis ;
 * toute adresse publique refusée, même avec un jeton valide.
 */
import { describe, it, expect } from 'vitest';
import {
  isAddressAllowed,
  isLoopbackAddress,
  isPrivateAddress,
  normalizeAddress,
  parseSubnet,
  subnetOf,
} from './networkGuard';

describe('garde réseau --server (ADR-0080)', () => {
  it('boucle locale, y compris IPv4 mappée en IPv6', () => {
    expect(isLoopbackAddress('127.0.0.1')).toBe(true);
    expect(isLoopbackAddress('::1')).toBe(true);
    expect(isLoopbackAddress('::ffff:127.0.0.1')).toBe(true);
    expect(isLoopbackAddress('128.0.0.1')).toBe(false);
    expect(normalizeAddress('::FFFF:192.168.1.5')).toBe('192.168.1.5');
  });

  it('plages privées reconnues, adresses publiques non', () => {
    for (const ip of ['10.0.0.8', '172.16.0.1', '172.31.255.1', '192.168.1.20', '169.254.3.4']) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ['8.8.8.8', '172.32.0.1', '172.15.0.1', '192.169.0.1', '::1', 'x']) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });

  it('sans sous-réseau : la boucle locale seulement, jamais « tout »', () => {
    for (const ip of ['192.168.1.20', '10.0.0.8', '8.8.8.8', '172.16.0.1', 'fd12::1']) {
      expect(isAddressAllowed(ip, []), ip).toBe(false);
    }
    expect(isAddressAllowed('127.0.0.1', [])).toBe(true);
  });

  it('adresse absente ou illisible : refusée', () => {
    const lan = parseSubnet('192.168.1.0/24')!;
    expect(isAddressAllowed(undefined, [lan])).toBe(false);
    expect(isAddressAllowed('unknown', [lan])).toBe(false);
    expect(isAddressAllowed('300.1.1.1', [lan])).toBe(false);
  });

  it('sous-réseau d’une interface : adresse + masque', () => {
    expect(subnetOf('192.168.10.42', '255.255.255.0')).toEqual(parseSubnet('192.168.10.0/24'));
    expect(subnetOf('10.1.2.3', '255.0.0.0')).toEqual(parseSubnet('10.0.0.0/8'));
    expect(subnetOf('10.1.2.3', '255.0.255.0')).toBeNull();
    expect(subnetOf('x', '255.255.255.0')).toBeNull();
  });

  it('sous-réseau saisi : seules ses adresses (et la boucle locale) sont admises', () => {
    const subnet = parseSubnet('192.168.10.0/24');
    expect(subnet).not.toBeNull();
    expect(isAddressAllowed('192.168.10.77', [subnet!])).toBe(true);
    expect(isAddressAllowed('192.168.11.77', [subnet!])).toBe(false);
    expect(isAddressAllowed('10.0.0.1', [subnet!])).toBe(false);
    expect(isAddressAllowed('127.0.0.1', [subnet!])).toBe(true);
  });

  it('sous-réseau invalide ou trop large : refusé', () => {
    for (const v of ['192.168.10.0', '192.168.10.0/33', '192.168.10.0/7', 'x/24', '', 24, null]) {
      expect(parseSubnet(v), String(v)).toBeNull();
    }
    expect(parseSubnet('192.168.10.99/24')).toEqual(parseSubnet('192.168.10.0/24'));
  });
});
