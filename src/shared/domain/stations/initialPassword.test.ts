import { describe, expect, it } from 'vitest';
import {
  adminPasswordExitCode,
  generateInitialPassword,
  INITIAL_PASSWORD_ALPHABET,
  INITIAL_PASSWORD_LENGTH,
  shouldShowPassword,
} from './initialPassword';

const seeded = (seed: number) => {
  let s = seed;
  return (count: number) =>
    Array.from({ length: count }, () => {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      return (s >> 16) & 0xff;
    });
};

describe('mot de passe initial de l’image (ADR-0075 § 2)', () => {
  it('16 caractères, alphabet sans 0 O 1 l I', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const pw = generateInitialPassword(seeded(seed));
      expect(pw).toHaveLength(INITIAL_PASSWORD_LENGTH);
      expect(pw).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{16}$/);
      expect(pw).not.toMatch(/[0O1lI]/);
    }
    expect(INITIAL_PASSWORD_LENGTH).toBeGreaterThanOrEqual(16);
    expect(INITIAL_PASSWORD_ALPHABET).not.toMatch(/[0O1lI]/);
  });

  it('deux tirages différents donnent deux mots de passe différents (aucune valeur figée)', () => {
    expect(generateInitialPassword(seeded(1))).not.toBe(generateInitialPassword(seeded(2)));
  });

  it('rejette les octets qui biaiseraient le tirage', () => {
    const size = INITIAL_PASSWORD_ALPHABET.length;
    const limit = 256 - (256 % size);
    // Octets >= limit ignorés, puis octets valides : le résultat ne dépend que des valides
    const calls: number[][] = [
      Array(32).fill(255),
      Array.from({ length: 32 }, (_, i) => i % limit),
    ];
    const pw = generateInitialPassword(() => calls.shift() ?? Array(32).fill(0));
    expect(pw).toHaveLength(16);
    expect(pw).toBe(
      Array.from({ length: 16 }, (_, i) => INITIAL_PASSWORD_ALPHABET[i % size]).join('')
    );
  });

  it('sortie du process : refus = 1 ; mot de passe affiché seulement s’il est posé', () => {
    expect(adminPasswordExitCode('refused')).toBe(1);
    for (const o of ['created', 'reset', 'unchanged'] as const) {
      expect(adminPasswordExitCode(o)).toBe(0);
    }
    expect(shouldShowPassword('created')).toBe(true);
    expect(shouldShowPassword('reset')).toBe(true);
    expect(shouldShowPassword('unchanged')).toBe(false);
    expect(shouldShowPassword('refused')).toBe(false);
  });
});
