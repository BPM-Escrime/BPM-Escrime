/** QR « Rejoindre la salle » (#2460, docs/adr/0029) */
import { describe, it, expect } from 'vitest';
import { buildJoinCode, parseJoinCode, sameFingerprint } from './joinCode';

const FP = Array.from({ length: 32 }, () => 'AB').join(':');
const HEX = 'AB'.repeat(32);

describe('joinCode', () => {
  it('adresse et empreinte, rien d’autre', () => {
    const code = buildJoinCode('https://192.168.1.10:3443', FP)!;
    expect(code).toBe(`https://192.168.1.10:3443/#bpm-join=${HEX}`);
    expect(parseJoinCode(code)).toEqual({ url: 'https://192.168.1.10:3443', fingerprint: FP });
  });

  it('ni HTTP, ni empreinte tronquée, ni identifiants dans l’adresse', () => {
    expect(buildJoinCode('http://192.168.1.10:3000', FP)).toBeNull();
    expect(buildJoinCode('https://192.168.1.10', 'AB:CD')).toBeNull();
    expect(parseJoinCode(`http://h/#bpm-join=${HEX}`)).toBeNull();
    expect(parseJoinCode(`https://u:p@h/#bpm-join=${HEX}`)).toBeNull();
    expect(parseJoinCode('https://h/#bpm-join=AB')).toBeNull();
    expect(parseJoinCode('https://exemple.test/')).toBeNull();
  });

  it('même empreinte quelle que soit l’écriture', () => {
    expect(sameFingerprint(FP, HEX.toLowerCase())).toBe(true);
    expect(sameFingerprint(FP, 'CD'.repeat(32))).toBe(false);
    expect(sameFingerprint('', '')).toBe(false);
  });
});
