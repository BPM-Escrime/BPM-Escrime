import { describe, expect, it } from 'vitest';
import {
  finishedSalves,
  MAX_SALVES,
  nextSalveCount,
  salveAllowed,
  salveCount,
  sessionSalvesTotal,
} from './salves';

describe('salves (docs/adr/0056)', () => {
  const base = { trainingMode: true, laserSabre: true, hasMatch: true, matchStatus: 'in_progress' };

  it('permise en entraînement, Sabre Laser, combat en cours', () => {
    expect(salveAllowed(base)).toEqual({ ok: true });
    expect(salveAllowed({ ...base, laserSabre: undefined })).toEqual({ ok: true });
  });

  it('refusée hors entraînement, hors Sabre Laser, sans combat, avant départ, après fin', () => {
    expect(salveAllowed({ ...base, trainingMode: false }).ok).toBe(false);
    expect(salveAllowed({ ...base, laserSabre: false }).ok).toBe(false);
    expect(salveAllowed({ ...base, hasMatch: false }).ok).toBe(false);
    expect(salveAllowed({ ...base, matchStatus: 'not_started' })).toEqual({
      ok: false,
      reason: 'not_started',
    });
    expect(salveAllowed({ ...base, matchStatus: 'finished' }).ok).toBe(false);
  });

  it('compétition : seulement si le réglage est allumé (amendement docs/adr/0056)', () => {
    const comp = { ...base, trainingMode: false };
    expect(salveAllowed({ ...comp, competitionEnabled: true })).toEqual({ ok: true });
    expect(salveAllowed({ ...comp, competitionEnabled: false }).ok).toBe(false);
    expect(salveAllowed({ ...comp, competitionEnabled: true, laserSabre: false }).ok).toBe(false);
  });

  it('compte normalisé et plafonné', () => {
    expect(salveCount(3)).toBe(3);
    expect(salveCount(-1)).toBeUndefined();
    expect(salveCount(1.5)).toBeUndefined();
    expect(salveCount('2')).toBeUndefined();
    expect(salveCount(MAX_SALVES + 1)).toBeUndefined();
    expect(nextSalveCount(undefined)).toBe(1);
    expect(nextSalveCount(4)).toBe(5);
    expect(nextSalveCount(MAX_SALVES)).toBe(MAX_SALVES);
  });

  it('combat terminé : salves gardées seulement si comptées', () => {
    expect(finishedSalves(undefined, undefined)).toBeNull();
    expect(finishedSalves(0, 0)).toBeNull();
    expect(finishedSalves(2, undefined)).toEqual({ salvesA: 2, salvesB: 0 });
  });

  it('total de la séance : les deux côtés de chaque combat, valeurs invalides ignorées', () => {
    expect(sessionSalvesTotal([])).toBe(0);
    expect(
      sessionSalvesTotal([{ salvesA: 2, salvesB: 1 }, {}, { salvesA: 4 }, { salvesB: -3 }])
    ).toBe(7);
  });
});
