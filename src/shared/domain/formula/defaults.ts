/**
 * BPM - Escrime - Réglages par défaut d'une épreuve (#1880, lot 0 ; docs/adr/0012)
 * Une fonction pour la création (modale, MCP, --headless) et le repli d'une épreuve sans réglages.
 * Licensed under GPL-3.0
 */

import { Category, CompetitionSettings, CustomFormulaConfig, Weapon } from '../../types';
import { deriveSettingsFromFormula } from './customFormulaSettings';
import { getDefaultMaxScores, isOlympicWeapon } from './defaultMaxScores';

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

/** Touches « À la carte » et par équipes, taille d'équipe */
const CUSTOM_SCORES = { defaultPoolMaxScore: 5, defaultTableMaxScore: 15 } as const;
const MIN_TEAM_SIZE = 3;

/** Paramètres numériques exigés par la validation DB, pour compléter des réglages anciens */
export const REQUIRED_SETTINGS_DEFAULTS = {
  ...CUSTOM_SCORES,
  poolRounds: BASE.poolRounds,
  defaultRanking: BASE.defaultRanking,
  minTeamSize: MIN_TEAM_SIZE,
};

function creationSettings(input: DefaultCompetitionSettingsInput): CompetitionSettings | undefined {
  const { weapon, category, isTeamEvent = false, customFormula } = input;
  const teamSettings = {
    minTeamSize: input.teamSize ?? MIN_TEAM_SIZE,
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
      ...CUSTOM_SCORES,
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
      ...CUSTOM_SCORES,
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
      minTeamSize: MIN_TEAM_SIZE,
    };
  }

  return undefined;
}

/**
 * Réglages de repli d'une épreuve sans réglages enregistrés (#2013, étape A) : repli base
 * (rowMappers) et fenêtre de propriétés. Armes olympiques et Sabre Laser → getDefaultMaxScores ;
 * autres armes → 5 / 21. Petite finale : « À la carte » seulement (docs/adr/0012) ; le Sabre Laser
 * individuel reste sans, bien que créé avec 3e place depuis #2370 (docs/adr/0047).
 */
function fallbackSettings(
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
    thirdPlaceMatch: weapon === Weapon.CUSTOM,
    signTableauMatches: false,
    blackCardEnabled: false,
    minTeamSize: MIN_TEAM_SIZE,
  };
}

type FallbackInput = {
  weapon: Weapon | string | undefined;
  category: Category | string | undefined;
};

/** Défauts d'une épreuve : une fonction, un `mode` (docs/adr/0012) */
export function defaultSettings<M extends 'create' | 'fallback'>(
  input: M extends 'create' ? DefaultCompetitionSettingsInput : FallbackInput,
  mode: M
): M extends 'fallback' ? CompetitionSettings : CompetitionSettings | undefined {
  const settings =
    mode === 'create'
      ? creationSettings(input as DefaultCompetitionSettingsInput)
      : fallbackSettings(input.weapon, input.category);
  return settings as M extends 'fallback' ? CompetitionSettings : CompetitionSettings | undefined;
}

/** Réglages appliqués à la création d'une épreuve */
export const buildDefaultCompetitionSettings = (
  input: DefaultCompetitionSettingsInput
): CompetitionSettings | undefined => defaultSettings(input, 'create');

/** Réglages de repli d'une épreuve sans réglages enregistrés */
export const getFallbackCompetitionSettings = (
  weapon: Weapon | string | undefined,
  category: Category | string | undefined
): CompetitionSettings => defaultSettings({ weapon, category }, 'fallback');
