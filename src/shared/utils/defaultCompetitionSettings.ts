/**
 * BPM - Escrime - Réglages par défaut d'une nouvelle épreuve (#1880, lot 0)
 * Source unique pour la modale de création et la couche domaine (MCP, --headless).
 * Licensed under GPL-3.0
 */

import { Category, CompetitionSettings, CustomFormulaConfig, Weapon } from '../types';
import { deriveSettingsFromFormula } from '../domain/formula/customFormulaSettings';
import { getDefaultMaxScores, isOlympicWeapon } from '../domain/formula/defaultMaxScores';

export interface DefaultCompetitionSettingsInput {
  weapon: Weapon;
  category: Category;
  isTeamEvent?: boolean;
  teamSize?: number;
  teamReserveCount?: number;
  /** Sabre Laser équipe uniquement */
  laserTeamMode?: 'touches' | 'points';
  /** Sabre Laser équipe uniquement : relais FIE ou format arène */
  teamFormat?: 'fie-relay' | 'laser-arena';
  /** Arme CUSTOM uniquement */
  customFormula?: CustomFormulaConfig;
}

const BASE = {
  defaultPoolTimerSeconds: 180,
  defaultTableTimerSeconds: 180,
  poolRounds: 1,
  hasDirectElimination: true,
  manualRanking: false,
  defaultRanking: 9999,
  randomScore: false,
  // Signature des tireurs sur tablette au tableau : pré-activée pour une nouvelle épreuve (#2941)
  signTableauMatches: true,
} as const;

/**
 * Réglages appliqués à la création d'une épreuve.
 */
export function buildDefaultCompetitionSettings(
  input: DefaultCompetitionSettingsInput
): CompetitionSettings | undefined {
  const { weapon, category, isTeamEvent = false, customFormula } = input;
  const teamSettings = {
    minTeamSize: input.teamSize ?? 3,
    teamReserveCount: input.teamReserveCount ?? 1,
    ...(weapon === Weapon.LASER
      ? {
          laserTeamMode: input.laserTeamMode ?? 'touches',
          teamFormat: input.teamFormat ?? 'fie-relay',
        }
      : {}),
  };

  if (weapon === Weapon.CUSTOM) {
    return {
      ...BASE,
      defaultPoolMaxScore: 5,
      defaultTableMaxScore: 15,
      thirdPlaceMatch: true,
      ...(customFormula ? { customFormula } : {}),
      ...teamSettings,
      // Réglages issus de la formule personnalisée (#1125)
      ...(customFormula ? deriveSettingsFromFormula(customFormula) : {}),
    };
  }

  if (isTeamEvent) {
    return {
      ...BASE,
      defaultPoolMaxScore: 5,
      defaultTableMaxScore: 15,
      thirdPlaceMatch: false,
      ...teamSettings,
    };
  }

  if (isOlympicWeapon(weapon) || weapon === Weapon.LASER) {
    // Scores par défaut selon la catégorie (#1826)
    const scores = getDefaultMaxScores(weapon, category);
    return {
      ...BASE,
      defaultPoolMaxScore: scores.pool,
      defaultTableMaxScore: scores.table,
      // Sabre Laser individuel : « On tire la 3e place » (ASL-FFE, livret 2, IX.2.4 et VIII.2.4,
      // septembre 2026 ; #2370, docs/adr/0047 amendée le 2026-12-14). Équipes : sans source (XII)
      thirdPlaceMatch: weapon === Weapon.LASER,
      minTeamSize: 3,
    };
  }

  return undefined;
}

/**
 * Réglages de repli d'une épreuve sans réglages enregistrés (#2013, étape A).
 * Source unique pour le repli base (rowMappers) et la fenêtre de propriétés :
 * armes olympiques et Sabre Laser → getDefaultMaxScores ; autres armes → 5 / 21.
 * Pas de petite finale par défaut : épreuve existante, dont la formule ne change pas. Le Sabre
 * Laser individuel compris, bien que créé avec 3e place depuis #2370 (docs/adr/0047).
 */
export function getFallbackCompetitionSettings(
  weapon: Weapon | string | undefined,
  category: Category | string | undefined
): CompetitionSettings {
  const scores =
    isOlympicWeapon(weapon) || weapon === Weapon.LASER
      ? getDefaultMaxScores(weapon, category)
      : { pool: 5, table: 21 };
  return {
    ...BASE,
    defaultPoolMaxScore: scores.pool,
    defaultTableMaxScore: scores.table,
    thirdPlaceMatch: false,
    signTableauMatches: false,
    blackCardEnabled: false,
    minTeamSize: 3,
  };
}
