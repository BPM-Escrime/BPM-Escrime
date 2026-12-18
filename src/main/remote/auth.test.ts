import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  LoginGuard,
  MAX_TOKENS_PER_SCOPE,
  MinuteRateLimiter,
  TOKEN_TTL_MS,
  assertPasswordStrength,
  hashPassword,
  isTokenValid,
  issueToken,
  parseCookies,
  readCookie,
  purgeExpiredTokens,
  verifyPassword,
  verifyPasswordAsync,
} from './auth';

afterEach(() => vi.useRealTimers());

describe('parseCookies', () => {
  it('décode les paires et ignore les parties malformées', () => {
    expect(parseCookies('a=1; b=hello%20world; bad; c=%E0%A4%A')).toEqual({
      a: '1',
      b: 'hello world',
    });
    expect(parseCookies(undefined)).toEqual({});
  });

  it('readCookie : un seul cookie, parties malformées ignorées', () => {
    const h = 'a=1; bad; c=%E0%A4%A; bp_dt_token=t%20k';
    expect(readCookie(h, 'bp_dt_token')).toBe('t k');
    expect(readCookie(h, 'c')).toBeUndefined();
    expect(readCookie(undefined, 'a')).toBeUndefined();
  });

  it('ignore les noms qui viseraient le prototype', () => {
    const c = parseCookies('__proto__=x; constructor=y; prototype=z; bp_dt_token=t');
    expect(Object.keys(c)).toEqual(['bp_dt_token']);
    expect(Object.getPrototypeOf(c)).toBeNull();
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
});

describe('mots de passe scrypt', () => {
  it('hash salé, vérification à temps constant', () => {
    const h = hashPassword('secret123');
    expect(h).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
    expect(hashPassword('secret123')).not.toBe(h);
    expect(verifyPassword('secret123', h)).toBe(true);
    expect(verifyPassword('secret124', h)).toBe(false);
    expect(verifyPassword(42, h)).toBe(false);
    expect(verifyPassword('secret123', 'md5$x$y')).toBe(false);
  });

  it('variante asynchrone équivalente (#1154)', async () => {
    const h = hashPassword('secret123');
    await expect(verifyPasswordAsync('secret123', h)).resolves.toBe(true);
    await expect(verifyPasswordAsync('secret124', h)).resolves.toBe(false);
    await expect(verifyPasswordAsync(42, h)).resolves.toBe(false);
    await expect(verifyPasswordAsync('secret123', null)).resolves.toBe(false);
    await expect(verifyPasswordAsync('secret123', 'md5$x$y')).resolves.toBe(false);
    await expect(verifyPasswordAsync('secret123', 'scrypt$zz$')).resolves.toBe(false);
  });

  it('refuse un mot de passe trop court, accepte le vide (suppression)', () => {
    expect(() => assertPasswordStrength('court')).toThrow(/trop court/);
    expect(() => assertPasswordStrength('')).not.toThrow();
  });
});

describe('jetons de session', () => {
  it('valides jusqu’à expiration, puis supprimés', () => {
    vi.useFakeTimers();
    const store = new Map<string, number>();
    const t = issueToken(store);
    expect(isTokenValid(store, t)).toBe(true);
    vi.advanceTimersByTime(TOKEN_TTL_MS);
    expect(isTokenValid(store, t)).toBe(false);
    expect(store.has(t)).toBe(false);
  });

  it('plafond par portée : évince les plus anciens', () => {
    const store = new Map<string, number>();
    const first = issueToken(store);
    for (let i = 0; i < MAX_TOKENS_PER_SCOPE; i++) issueToken(store);
    expect(store.size).toBe(MAX_TOKENS_PER_SCOPE);
    expect(store.has(first)).toBe(false);
  });

  it('purge des jetons expirés', () => {
    const store = new Map([
      ['old', 10],
      ['new', 1000],
    ]);
    purgeExpiredTokens(store, 500);
    expect([...store.keys()]).toEqual(['new']);
  });
});

describe('LoginGuard', () => {
  it('5 tentatives par IP et par minute', () => {
    const g = new LoginGuard();
    for (let i = 0; i < 5; i++) expect(g.check('1.1.1.1', 'arena1')).toBeNull();
    expect(g.check('1.1.1.1', 'arena1')).toEqual({ retryAfterSec: 60 });
    expect(g.check('2.2.2.2', 'arena1')).toBeNull();
  });

  it('blocage exponentiel après 5 échecs, alerte opérateur, levé par un succès', async () => {
    const onLockout = vi.fn();
    const g = new LoginGuard(onLockout);
    g.failureDelayMs = 0;
    for (let i = 0; i < 5; i++) await g.recordFailure('1.1.1.1', 'arena1');
    expect(onLockout).toHaveBeenCalledOnce();
    g.attempts.clear();
    expect(g.check('1.1.1.1', 'arena1')?.retryAfterSec).toBeGreaterThan(0);
    g.recordSuccess('1.1.1.1');
    expect(g.check('1.1.1.1', 'arena1')).toBeNull();
  });
});

describe('MinuteRateLimiter', () => {
  it('limite par clé sur une minute', () => {
    vi.useFakeTimers();
    const l = new MinuteRateLimiter(2);
    expect(l.hit('ip')).toBe(true);
    expect(l.hit('ip')).toBe(true);
    expect(l.hit('ip')).toBe(false);
    vi.advanceTimersByTime(60_001);
    expect(l.hit('ip')).toBe(true);
  });
});

describe('LoginGuard : verrou fixe de --server (ADR-0080 point 4)', () => {
  it('5 échecs puis 15 minutes exactement, sans croissance exponentielle', async () => {
    vi.useFakeTimers();
    const lockMs = 15 * 60_000;
    const guard = new LoginGuard(() => {}, lockMs);
    guard.failureDelayMs = 0;
    for (let i = 0; i < 4; i++) await guard.recordFailure('10.0.0.5|admin', 'station');
    expect(guard.check('10.0.0.5|admin', 'station')).toBeNull();
    await guard.recordFailure('10.0.0.5|admin', 'station');
    expect(guard.check('10.0.0.5|admin', 'station')).toEqual({ retryAfterSec: lockMs / 1000 });
    // Un autre compte depuis la même adresse n'est pas verrouillé
    expect(guard.check('10.0.0.5|autre', 'station')).toBeNull();
    // Sixième échec après le verrou : toujours 15 minutes, pas 30
    vi.advanceTimersByTime(lockMs + 1000);
    await guard.recordFailure('10.0.0.5|admin', 'station');
    expect(guard.check('10.0.0.5|admin', 'station')).toEqual({ retryAfterSec: lockMs / 1000 });
    guard.recordSuccess('10.0.0.5|admin');
    expect(guard.check('10.0.0.5|admin', 'station')).toBeNull();
  });

  it('clé de verrou distincte de l’adresse : la limite par minute reste par adresse', async () => {
    const guard = new LoginGuard(() => {}, 15 * 60_000);
    guard.failureDelayMs = 0;
    // 5 essais par minute depuis la même adresse, quels que soient les comptes
    for (let i = 0; i < 5; i++)
      expect(guard.check('10.0.0.5', 'station', `10.0.0.5|c${i}`)).toBeNull();
    expect(guard.check('10.0.0.5', 'station', '10.0.0.5|c9')).not.toBeNull();
    // Le verrou après échecs suit la clé : compte A verrouillé, pas compte B
    const g2 = new LoginGuard(() => {}, 15 * 60_000);
    g2.failureDelayMs = 0;
    for (let i = 0; i < 5; i++) await g2.recordFailure('10.0.0.6', 'station', '10.0.0.6|a');
    expect(g2.failures.has('10.0.0.6|a')).toBe(true);
    expect(g2.failures.has('10.0.0.6')).toBe(false);
  });
});
