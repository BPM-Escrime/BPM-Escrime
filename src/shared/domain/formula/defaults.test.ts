import { describe, it, expect } from 'vitest';
import { Category, Weapon } from '../../types';
import {
  buildDefaultCompetitionSettings,
  defaultSettings,
  getFallbackCompetitionSettings,
} from './defaults';
import { createDefaultCustomFormula } from '../../utils/tournamentTemplates';
import { deriveSettingsFromFormula } from './customFormulaSettings';

describe('buildDefaultCompetitionSettings', () => {
  it('arme olympique individuelle : scores selon la catégorie', () => {
    const s = buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR });
    expect(s).toMatchObject({
      defaultPoolMaxScore: 5,
      defaultTableMaxScore: 15,
      defaultPoolTimerSeconds: 180,
      defaultTableTimerSeconds: 180,
      poolRounds: 1,
      hasDirectElimination: true,
      thirdPlaceMatch: false,
      minTeamSize: 3,
    });
    expect(s).not.toHaveProperty('teamReserveCount');
  });

  it('M9 : 3 touches en poule, 6 au tableau', () => {
    const s = buildDefaultCompetitionSettings({ weapon: Weapon.FOIL, category: Category.U9 });
    expect(s?.defaultPoolMaxScore).toBe(3);
    expect(s?.defaultTableMaxScore).toBe(6);
  });

  it('équipe : taille et remplaçants repris', () => {
    const s = buildDefaultCompetitionSettings({
      weapon: Weapon.SABRE,
      category: Category.SENIOR,
      isTeamEvent: true,
      teamSize: 4,
      teamReserveCount: 2,
    });
    expect(s).toMatchObject({ minTeamSize: 4, teamReserveCount: 2, defaultTableMaxScore: 15 });
    expect(s).not.toHaveProperty('laserTeamMode');
  });

  it('Sabre Laser équipe : mode et format', () => {
    const s = buildDefaultCompetitionSettings({
      weapon: Weapon.LASER,
      category: Category.SENIOR,
      isTeamEvent: true,
      teamFormat: 'laser-arena',
    });
    expect(s).toMatchObject({ laserTeamMode: 'touches', teamFormat: 'laser-arena' });
  });

  it('Sabre Laser individuel : score max 25 / 25 (provisoire, #2208), 3e place tirée (#2370)', () => {
    expect(
      buildDefaultCompetitionSettings({ weapon: Weapon.LASER, category: Category.SENIOR })
    ).toMatchObject({ defaultPoolMaxScore: 25, defaultTableMaxScore: 25, thirdPlaceMatch: true });
  });

  it('Sabre Laser par équipes : pas de 3e place, faute de source (livret 2, XII ; #2370)', () => {
    for (const teamFormat of ['fie-relay', 'laser-arena'] as const)
      expect(
        buildDefaultCompetitionSettings({
          weapon: Weapon.LASER,
          category: Category.SENIOR,
          isTeamEvent: true,
          teamFormat,
        })?.thirdPlaceMatch
      ).toBe(false);
  });

  it('arme personnalisée : formule et réglages dérivés', () => {
    const customFormula = createDefaultCustomFormula();
    const s = buildDefaultCompetitionSettings({
      weapon: Weapon.CUSTOM,
      category: Category.SENIOR,
      customFormula,
    });
    expect(s?.customFormula).toBe(customFormula);
    // Le mode spécial n'est plus écrit (docs/adr/0043, F4e)
    expect(s?.specialMode).toBeUndefined();
    expect(s).toMatchObject(deriveSettingsFromFormula(customFormula));
  });
});

describe('signature au tableau (#2941)', () => {
  it('pré-activée à la création, pas pour une épreuve existante sans réglages', () => {
    const input = { weapon: Weapon.EPEE, category: Category.SENIOR };
    expect(buildDefaultCompetitionSettings(input)?.signTableauMatches).toBe(true);
    expect(getFallbackCompetitionSettings(input.weapon, input.category).signTableauMatches).toBe(
      false
    );
  });
});

describe('convergence des défauts (docs/adr/0012)', () => {
  it('« À la carte » : 3e place à la création comme au repli ; classement par défaut 9999', () => {
    const input = { weapon: Weapon.CUSTOM, category: Category.SENIOR };
    expect(buildDefaultCompetitionSettings(input)).toMatchObject({
      defaultPoolMaxScore: 5,
      defaultTableMaxScore: 15,
      thirdPlaceMatch: true,
      defaultRanking: 9999,
    });
    expect(getFallbackCompetitionSettings(input.weapon, input.category)).toMatchObject({
      defaultPoolMaxScore: 5,
      defaultTableMaxScore: 21,
      thirdPlaceMatch: true,
      defaultRanking: 9999,
    });
  });
});

describe('defaultSettings', () => {
  it('mode create et mode fallback', () => {
    const input = { weapon: Weapon.EPEE, category: Category.SENIOR };
    expect(defaultSettings(input, 'create')).toEqual(buildDefaultCompetitionSettings(input));
    expect(defaultSettings(input, 'fallback').thirdPlaceMatch).toBe(false);
  });
});
