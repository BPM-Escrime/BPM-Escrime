/**
 * BPM - Escrime - Réglages effectifs d'une formule personnalisée (arme CUSTOM) (#1125)
 * La formule (score max, chrono, tours, qualifiés, 3e place) prime sur les réglages par défaut.
 * Licensed under GPL-3.0
 */

import {
  AdvancementRule,
  CompetitionSettings,
  CustomDEConfig,
  CustomFormulaConfig,
  CustomPoolRoundConfig,
  CustomScoringConfig,
  PoolRanking,
  Weapon,
} from '../types';
import { WITHDRAWN_STATUSES } from '../domain/fencers/fencerStatus';
import { isLegacyRapieres } from '../domain/formula/rapieresFormula';

const poolRoundConfigs = (formula: CustomFormulaConfig): CustomPoolRoundConfig[] =>
  formula.phases.filter(p => p.type === 'pool_round').map(p => p.config as CustomPoolRoundConfig);

const deConfig = (formula: CustomFormulaConfig): CustomDEConfig | undefined =>
  formula.phases.find(p => p.type === 'direct_elimination')?.config as CustomDEConfig | undefined;

const positive = (n: unknown): number | undefined =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined;

/**
 * Ancienne formule v1 (`customFormula`) d'une épreuve « Autre » enregistrée sans `formula` :
 * lecture de compatibilité seulement (ADR-0036, amendée le 2026-11-30). Avec `formula`, c'est
 * elle qui fait foi : undefined, les lecteurs prennent la formule v2. Une épreuve enregistrée en
 * mode spécial rapières (docs/adr/0043, F4e) ne l'a jamais exécutée : lue par `formulaOf`.
 */
export function getActiveFormula(
  weapon: Weapon | string | undefined,
  settings: Partial<CompetitionSettings> | undefined
): CustomFormulaConfig | undefined {
  return weapon === Weapon.CUSTOM &&
    !settings?.formula &&
    !isLegacyRapieres(weapon, settings) &&
    settings?.customFormula?.phases?.length
    ? settings.customFormula
    : undefined;
}

/** Formule v2 enregistrée (source, ADR-0036) ; undefined : épreuve d'avant, lue en v1 */
const storedFormula = (settings: Partial<CompetitionSettings> | undefined) =>
  settings?.formula?.version === 2 ? settings.formula : undefined;

/** Réglages dérivés de la formule (champs absents = réglage par défaut conservé) */
export function deriveSettingsFromFormula(
  formula: CustomFormulaConfig
): Partial<CompetitionSettings> {
  const pools = poolRoundConfigs(formula);
  const de = deConfig(formula);
  const derived: Partial<CompetitionSettings> = {
    poolRounds: Math.max(1, pools.length),
    hasDirectElimination: !!de,
  };
  const pool = pools[0];
  const poolMax = positive(pool?.maxScore) ?? positive(pool?.scoring?.maxScore);
  if (poolMax) derived.defaultPoolMaxScore = poolMax;
  const poolTimer = positive(pool?.timerSeconds);
  if (poolTimer) derived.defaultPoolTimerSeconds = poolTimer;
  if (de) {
    const deMax = positive(de.maxScore) ?? positive(de.scoring?.maxScore);
    if (deMax) derived.defaultTableMaxScore = deMax;
    const deTimer = positive(de.timerSeconds);
    if (deTimer) derived.defaultTableTimerSeconds = deTimer;
    derived.thirdPlaceMatch = !!de.thirdPlaceMatch;
  }
  const last = pools[pools.length - 1];
  if (de && last) derived.poolWinnersOnly = last.advancementRule?.mode === 'pool_winner';
  if (formula.ruleSet === 'modern') {
    const rest = formula.restTimeSeconds;
    derived.restTimeSeconds =
      typeof rest === 'number' && Number.isFinite(rest) ? Math.max(0, rest) : 60;
  }
  return derived;
}

/** Règles des armes modernes en match : épée, fleuret, sabre, ou formule personnalisée qui les choisit */
export function usesModernRules(
  weapon: Weapon | string | undefined | null,
  settings: Partial<CompetitionSettings> | undefined
): boolean {
  if (weapon === Weapon.EPEE || weapon === Weapon.FOIL || weapon === Weapon.SABRE) return true;
  // Épreuve du mode spécial rapières, lue comme la formule des rapières : règles modernes par défaut
  if (isLegacyRapieres(weapon, settings)) return settings?.customFormula?.ruleSet !== 'laser';
  // Règles de la formule « Autre » : `general.ruleSet` de la formule v2, sinon de la v1
  const stored = weapon === Weapon.CUSTOM ? storedFormula(settings) : undefined;
  if (stored) return stored.general.ruleSet === 'modern';
  return getActiveFormula(weapon ?? undefined, settings)?.ruleSet === 'modern';
}

/**
 * Barème personnalisé envoyé à la tablette arbitre (null = vue standard de l'arme).
 * Règles armes modernes : seul un barème à zones change la vue ; en barème standard, vue
 * olympique (pas de +1, point au clic sur la case score) comme en épée / fleuret / sabre (#1936).
 */
export function remoteCustomScoring(
  weapon: Weapon | string | undefined | null,
  settings: Partial<CompetitionSettings> | undefined
): { pool?: CustomScoringConfig; de?: CustomScoringConfig } | null {
  if (weapon !== Weapon.CUSTOM) return null;
  // Barème du 1er tour et du tableau : formule v2 enregistrée, sinon ancienne v1
  const stored = storedFormula(settings);
  const phases = stored ? [] : (getActiveFormula(weapon, settings)?.phases ?? []);
  // v2 : barème absent = standard au score de la phase, comme la v1 convertie (customFormulaOf)
  const v2Scoring = (kind: 'pool' | 'tableau'): CustomScoringConfig | undefined => {
    const p = stored?.phases.find(x => x.kind === kind) as
      { scoring?: CustomScoringConfig; maxScore: number } | undefined;
    return p ? (p.scoring ?? { type: 'standard', maxScore: p.maxScore }) : undefined;
  };
  let pool: CustomScoringConfig | undefined = stored
    ? v2Scoring('pool')
    : (phases.find(p => p.type === 'pool_round')?.config as CustomPoolRoundConfig)?.scoring;
  let de: CustomScoringConfig | undefined = stored
    ? v2Scoring('tableau')
    : (phases.find(p => p.type === 'direct_elimination')?.config as CustomDEConfig)?.scoring;
  if (usesModernRules(weapon, settings)) {
    const zoned = (s?: CustomScoringConfig) =>
      s?.type === 'zones' && !!s.zones?.length ? s : undefined;
    pool = zoned(pool);
    de = zoned(de);
  }
  return pool || de ? { pool, de } : null;
}

/** Réglages effectifs : formule personnalisée appliquée par-dessus les réglages enregistrés */
export function resolveCompetitionSettings<T extends Partial<CompetitionSettings>>(
  weapon: Weapon | string | undefined,
  settings: T | undefined
): T {
  const formula = getActiveFormula(weapon, settings);
  const base = (settings ?? {}) as T;
  // Épreuve du mode spécial rapières, lue comme la formule des rapières : un tour de poules en
  // vagues, tableau des qualifiés (réglages plats conservés, docs/adr/0043, F4e)
  if (isLegacyRapieres(weapon, settings))
    return {
      ...base,
      poolRounds: 1,
      hasDirectElimination: true,
      poolWinnersOnly: false,
    };
  return formula ? { ...base, ...deriveSettingsFromFormula(formula) } : base;
}

/** Règle de qualification du tour de poules `roundIndex` (0 = 1er tour) */
export function getPoolRoundAdvancement(
  formula: CustomFormulaConfig | undefined,
  roundIndex: number
): AdvancementRule | undefined {
  return formula ? poolRoundConfigs(formula)[roundIndex]?.advancementRule : undefined;
}

/** Règle de qualification du dernier tour de poules vers le tableau */
export function getTableauAdvancement(
  formula: CustomFormulaConfig | undefined
): AdvancementRule | undefined {
  if (!formula || !deConfig(formula)) return undefined;
  const pools = poolRoundConfigs(formula);
  return pools[pools.length - 1]?.advancementRule;
}

// Nombre de qualifiés : règle du domaine (docs/adr/0002), réexportée
export { getAdvancementCount } from '../domain/ranking/advancement';
import { cutAtBar, getAdvancementCount, type TiedAtBar } from '../domain/ranking/advancement';

/** Abandon, forfait, exclusion (#1979, lot 4 : définition unique) */
const INACTIVE = WITHDRAWN_STATUSES;

/**
 * Classement réduit aux qualifiés pour le tableau (percentage / fixed_count / fixed_bracket).
 * Ex aequo à la barre : selon `rule.ties` (docs/adr/0040, coupe du domaine `cutAtBar`), tous
 * retenus par défaut. Classement inchangé si la règle prend tout le monde.
 */
export function applyTableauAdvancement(
  ranking: PoolRanking[],
  rule: AdvancementRule | undefined
): PoolRanking[] {
  return tableauAdvancementCut(ranking, rule).ranking;
}

/** Comme `applyTableauAdvancement`, avec les ex aequo à la barre au-delà du quota */
export function tableauAdvancementCut(
  ranking: PoolRanking[],
  rule: AdvancementRule | undefined,
  /** Hasard injecté pour le tirage au sort des ex aequo ('draw') */
  random?: () => number,
  /** Ordre du barrage clos (docs/adr/0049) */
  barrageOrder?: readonly string[]
): { ranking: PoolRanking[]; tiedAtBar: TiedAtBar | null } {
  const active = [...ranking]
    .filter(r => !INACTIVE.has(r.fencer.status))
    .sort((a, b) => a.rank - b.rank);
  const count = getAdvancementCount(active.length, rule);
  if (count === undefined || count >= active.length) return { ranking, tiedAtBar: null };
  const cut = cutAtBar(active, count, rule?.ties, undefined, random, barrageOrder);
  return { ranking: cut.qualified, tiedAtBar: cut.tiedAtBar };
}
