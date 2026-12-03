/**
 * Réglages du poste « Sabre Laser » sur la tablette arbitre (#2563) : contre-attaque (« CA »),
 * salve, correction manuelle du score (crayon). Règles pures de refereeScoring.js.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const req = createRequire(import.meta.url);
const S = req('./refereeScoring.js');

describe('contre-attaque (bouton CA)', () => {
  it('visible seulement en Sabre Laser avec le réglage allumé', () => {
    expect(S.counterAttackVisible({ isLaserSabre: true, laserCounterAttack: true })).toBe(true);
    expect(S.counterAttackVisible({ isLaserSabre: true, laserCounterAttack: false })).toBe(false);
    expect(S.counterAttackVisible({ isLaserSabre: true })).toBe(false); // absent = éteint (défaut)
    expect(S.counterAttackVisible({ isLaserSabre: false, laserCounterAttack: true })).toBe(false);
  });
});

describe('bouton salve : réglage du poste', () => {
  it('reste visible par défaut (absent) et disparaît quand le réglage est éteint', () => {
    const base = { isLaserSabre: true, isTrainingMode: true };
    expect(S.salveButtonVisible(base)).toBe(true);
    expect(S.salveButtonVisible({ ...base, laserSalve: true })).toBe(true);
    expect(S.salveButtonVisible({ ...base, laserSalve: false })).toBe(false);
  });
});

describe('correction manuelle du score (crayon)', () => {
  it('ajoute ou retire 1, 3 ou 5 points', () => {
    expect(S.ADJUST_STEPS).toEqual([1, 3, 5]);
    expect(S.adjustedScore(4, 5)).toBe(9);
    expect(S.adjustedScore(9, -3)).toBe(6);
    expect(S.adjustedScore(10, -1)).toBe(9);
  });

  it('ne descend jamais sous 0', () => {
    expect(S.adjustedScore(2, -5)).toBe(0);
    expect(S.adjustedScore(0, -1)).toBe(0);
  });

  it('ignore les valeurs non numériques', () => {
    expect(S.adjustedScore(undefined, 3)).toBe(3);
    expect(S.adjustedScore(4, NaN)).toBe(4);
  });

  it('sort de la mort subite challenger si un score repasse sous 10', () => {
    const exit = S.challengerExit({
      isSuddenDeath: true,
      isLaserSabre: true,
      overtimeType: 'challenger',
      scoreA: 9,
      scoreB: 10,
    });
    expect(exit).toEqual({ overtimeType: null, isSuddenDeath: false });
  });
});
