/**
 * Module arbitre /js/refereeIncident.js (#2501) : correction du chrono et motifs d'incident.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const req = createRequire(import.meta.url);
const I = req('./refereeIncident.js');

describe('refereeIncident.js isConventionalWeapon', () => {
  it('épée, fleuret et sabre conventionnels seulement', () => {
    expect(I.isConventionalWeapon('E')).toBe(true);
    expect(I.isConventionalWeapon('F')).toBe(true);
    expect(I.isConventionalWeapon('S')).toBe(true);
    expect(I.isConventionalWeapon('L')).toBe(false);
    expect(I.isConventionalWeapon('C')).toBe(false);
    expect(I.isConventionalWeapon(null)).toBe(false);
  });
});

describe('refereeIncident.js chronoFromParts', () => {
  const MAX = 18000; // 3:00 en centièmes

  it('accepte une valeur dans la période', () => {
    expect(I.chronoFromParts({ minutes: 2, seconds: 30, centis: 5 }, MAX)).toEqual({
      ok: true,
      cs: 15005,
    });
  });

  it('accepte 00:00 et la durée maximale exacte', () => {
    expect(I.chronoFromParts({ minutes: 0, seconds: 0, centis: 0 }, MAX)).toEqual({
      ok: true,
      cs: 0,
    });
    expect(I.chronoFromParts({ minutes: 3, seconds: 0, centis: 0 }, MAX)).toEqual({
      ok: true,
      cs: 18000,
    });
  });

  it('refuse un temps supérieur à la période', () => {
    expect(I.chronoFromParts({ minutes: 3, seconds: 0, centis: 1 }, MAX)).toEqual({
      ok: false,
      reason: 'too_long',
    });
  });

  it('refuse les valeurs hors bornes ou non entières', () => {
    expect(I.chronoFromParts({ minutes: 1, seconds: 60, centis: 0 }, MAX).ok).toBe(false);
    expect(I.chronoFromParts({ minutes: 1, seconds: 0, centis: 100 }, MAX).ok).toBe(false);
    expect(I.chronoFromParts({ minutes: -1, seconds: 0, centis: 0 }, MAX).ok).toBe(false);
    expect(I.chronoFromParts({ minutes: 1.5, seconds: 0, centis: 0 }, MAX).ok).toBe(false);
    expect(I.chronoFromParts({ minutes: '', seconds: 0, centis: 0 }, MAX).ok).toBe(false);
    expect(I.chronoFromParts(undefined, MAX).ok).toBe(false);
  });

  it('centièmes absents : 0', () => {
    expect(I.chronoFromParts({ minutes: 1, seconds: 0 }, MAX)).toEqual({ ok: true, cs: 6000 });
  });
});

describe('refereeIncident.js csToParts', () => {
  it('découpe les centièmes et aller-retour avec chronoFromParts', () => {
    const p = I.csToParts(15005);
    expect(p).toEqual({ minutes: 2, seconds: 30, centis: 5 });
    expect(I.chronoFromParts(p, 18000)).toEqual({ ok: true, cs: 15005 });
  });

  it('borne à 0 pour une valeur négative', () => {
    expect(I.csToParts(-40)).toEqual({ minutes: 0, seconds: 0, centis: 0 });
  });
});

describe('refereeIncident.js incidentDetail', () => {
  it('motifs d interruption : le motif seul', () => {
    expect(I.incidentDetail('medical', null)).toBe('medical');
    expect(I.incidentDetail('material', 'A')).toBe('material');
    expect(I.incidentDetail('other', undefined)).toBe('other');
  });

  it('abandon : tireur A ou B obligatoire', () => {
    expect(I.incidentDetail('abandon', 'B')).toBe('abandon:B');
    expect(I.incidentDetail('abandon', null)).toBeNull();
    expect(I.incidentDetail('abandon', 'C')).toBeNull();
  });

  it('motif inconnu refusé', () => {
    expect(I.incidentDetail('sortie', 'A')).toBeNull();
    expect(I.incidentDetail(undefined, 'A')).toBeNull();
  });
});
