/**
 * Réglages « Sabre Laser » servis à la tablette : un par contexte (docs/adr/0056, amendement).
 */
import { describe, it, expect } from 'vitest';
import { laserCounterAttackEnabled, laserSalveEnabled } from './laserSettings';
import { APP_SETTINGS_DEFAULTS, type AppSettingKey } from '../../shared/types/appSettings';

type Source = Parameters<typeof laserSalveEnabled>[0];
const ctx = (isTrainingMode: boolean, set: Partial<Record<AppSettingKey, unknown>> = {}) =>
  ({
    isTrainingMode,
    db: {
      settings: {
        getSetting: (k: AppSettingKey) => (k in set ? set[k] : APP_SETTINGS_DEFAULTS[k]),
      },
    },
  }) as unknown as Source;

describe('réglages Sabre Laser par contexte', () => {
  it('compétition : contre-attaque et salve éteintes par défaut', () => {
    expect(laserCounterAttackEnabled(ctx(false))).toBe(false);
    expect(laserSalveEnabled(ctx(false))).toBe(false);
  });

  it('les réglages d’entraînement ne valent pas en compétition', () => {
    const c = ctx(false, { laserCounterAttack: true, laserSalve: true });
    expect(laserCounterAttackEnabled(c)).toBe(false);
    expect(laserSalveEnabled(c)).toBe(false);
  });

  it('réglage de compétition allumé : servi en compétition, pas à l’entraînement', () => {
    const set = { laserCounterAttackCompetition: true, laserSalveCompetition: true };
    expect(laserCounterAttackEnabled(ctx(false, set))).toBe(true);
    expect(laserSalveEnabled(ctx(false, set))).toBe(true);
    expect(laserCounterAttackEnabled(ctx(true, set))).toBe(false);
  });
});
