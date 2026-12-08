/**
 * Réglages du poste « Sabre Laser » sur la tablette arbitre (#2563) : contre-attaque (« CA »),
 * salve. Règles pures de refereeScoring.js (crayon de correction retiré).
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

describe('crayon de correction retiré', () => {
  it("n'expose plus l'ajustement manuel", () => {
    expect(S.adjustedScore).toBeUndefined();
    expect(S.ADJUST_STEPS).toBeUndefined();
  });
});

describe('mort subite challenger', () => {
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
