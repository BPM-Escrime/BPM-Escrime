import { describe, it, expect } from 'vitest';
import { formatSubnet, proposeSubnets, validateAllowedSubnet } from './firstSetup';
import { parseSubnet } from './networkGuard';

describe('validateAllowedSubnet', () => {
  it('accepte une plage privée contenant le navigateur', () => {
    expect(validateAllowedSubnet('192.168.1.0/24', '192.168.1.20')).toEqual({
      ok: true,
      subnet: '192.168.1.0/24',
    });
  });
  it('normalise la base et accepte une IPv4 mappée', () => {
    expect(validateAllowedSubnet('192.168.1.77/24', '::ffff:192.168.1.20')).toEqual({
      ok: true,
      subnet: '192.168.1.0/24',
    });
  });
  it('refuse une plage publique, « tout » et trop large', () => {
    expect(validateAllowedSubnet('8.8.8.0/24', '8.8.8.8')).toEqual({
      ok: false,
      problem: 'public',
    });
    expect(validateAllowedSubnet('0.0.0.0/0', '192.168.1.20')).toEqual({
      ok: false,
      problem: 'invalid',
    });
    expect(validateAllowedSubnet('172.0.0.0/8', '172.16.0.5')).toEqual({
      ok: false,
      problem: 'public',
    });
    expect(validateAllowedSubnet('192.0.0.0/8', '192.168.1.20')).toEqual({
      ok: false,
      problem: 'public',
    });
  });
  it('refuse une saisie invalide', () => {
    for (const v of ['', 'abc', '192.168.1.0', '192.168.1.0/33', '192.168.1.0/7', 42, null]) {
      expect(validateAllowedSubnet(v, '192.168.1.20')).toEqual({ ok: false, problem: 'invalid' });
    }
  });
  it("refuse une plage qui exclut l'adresse du navigateur", () => {
    expect(validateAllowedSubnet('10.0.0.0/24', '192.168.1.20')).toEqual({
      ok: false,
      problem: 'excludes_client',
    });
  });
  it("refuse depuis la boucle locale : la plage doit contenir l'adresse du navigateur", () => {
    expect(validateAllowedSubnet('10.0.0.0/24', '127.0.0.1')).toEqual({
      ok: false,
      problem: 'excludes_client',
    });
    expect(validateAllowedSubnet('10.0.0.0/24', undefined)).toEqual({
      ok: false,
      problem: 'excludes_client',
    });
  });
});

describe('proposeSubnets', () => {
  it('une plage par sous-réseau, sans doublon', () => {
    const a = parseSubnet('192.168.1.0/24')!;
    expect(proposeSubnets([a, a, parseSubnet('10.0.0.0/8')!])).toEqual([
      '192.168.1.0/24',
      '10.0.0.0/8',
    ]);
    expect(formatSubnet(a)).toBe('192.168.1.0/24');
  });
});
