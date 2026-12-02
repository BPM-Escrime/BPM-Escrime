/**
 * BPM - Escrime - Validation de la formule (docs/adr/0012)
 * Une seule fonction, appelée par le moteur à chaque écriture de réglages (création,
 * modification) ; l'écran peut l'appeler pour afficher les erreurs. Pure : rend la liste des
 * écarts, sans lever.
 * Licensed under GPL-3.0
 */
import type { CompetitionSettings, CustomFormulaConfig, FormulaPhaseNode } from '../../types';
import { MAX_POOL_ROUNDS } from './formulaDraft';
import { FormulaScope, MAX_SCORE_LIMITS, maxScoreLimits } from './laserMaxScores';
import { tiesIssue } from '../ranking/advancement';
import { POOL_WAVES_SIZE, wavesSizeBounds } from '../pools/waves';

export { maxScoreLimits };
export type { FormulaScope };

export interface FormulaIssue {
  /** Réglage en cause (chemin pointé : customFormula.phases[0].config.maxScore) */
  field: string;
  message: string;
}

/** Bornes de la formule : une seule déclaration (alignée sur database/validation.ts) */
export const FORMULA_LIMITS = {
  poolMaxScore: MAX_SCORE_LIMITS.pool,
  tableMaxScore: MAX_SCORE_LIMITS.table,
  poolRounds: { min: 1, max: MAX_POOL_ROUNDS },
  poolSize: { min: 3, max: 64 },
  /** Tour en vagues (poolBoutOrder « waves » : 2 à 10 ; « waves_classic » : 2 à 15, docs/adr/0043) */
  poolSizeWaves: POOL_WAVES_SIZE,
  timerSeconds: { min: 1, max: 3600 },
} as const;

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const PHASE_TYPES = ['pool_round', 'direct_elimination', 'classification'];
const POOL_BOUT_ORDERS: readonly string[] = ['fie', 'free', 'waves', 'waves_classic'];
const ADVANCEMENT = [
  'all',
  'percentage',
  'fixed_count',
  'fixed_bracket',
  'pool_winner',
  'pool_heads',
];

function range(
  out: FormulaIssue[],
  field: string,
  v: unknown,
  { min, max }: { min: number; max?: number }
) {
  if (v === undefined) return;
  if (!isInt(v) || v < min || (max !== undefined && v > max)) {
    out.push({
      field,
      message: max !== undefined ? `entier de ${min} à ${max} attendu` : `entier ≥ ${min} attendu`,
    });
  }
}

function checkPhase(out: FormulaIssue[], node: FormulaPhaseNode, i: number, sizeMin: number) {
  const at = `customFormula.phases[${i}]`;
  if (typeof node?.id !== 'string' || !node.id) {
    out.push({ field: `${at}.id`, message: 'identifiant requis' });
  }
  if (!PHASE_TYPES.includes(node?.type)) {
    out.push({ field: `${at}.type`, message: `type attendu : ${PHASE_TYPES.join(', ')}` });
    return;
  }
  const c = (node.config ?? {}) as unknown as Record<string, unknown>;
  range(out, `${at}.config.maxScore`, c.maxScore, { min: 1, max: 99 });
  range(out, `${at}.config.timerSeconds`, c.timerSeconds, FORMULA_LIMITS.timerSeconds);
  if (node.type === 'pool_round') {
    const sizes = { ...FORMULA_LIMITS.poolSize, min: sizeMin };
    range(out, `${at}.config.minPoolSize`, c.minPoolSize, sizes);
    range(out, `${at}.config.maxPoolSize`, c.maxPoolSize, sizes);
    if (isInt(c.minPoolSize) && isInt(c.maxPoolSize) && c.maxPoolSize < c.minPoolSize) {
      out.push({ field: `${at}.config.maxPoolSize`, message: 'inférieur à la taille minimum' });
    }
    const rule = c.advancementRule as { mode?: string; percentage?: number; count?: number };
    if (rule !== undefined) {
      if (!ADVANCEMENT.includes(rule?.mode ?? '')) {
        out.push({ field: `${at}.config.advancementRule.mode`, message: 'mode inconnu' });
      } else if (rule.mode === 'percentage') {
        range(out, `${at}.config.advancementRule.percentage`, rule.percentage, {
          min: 1,
          max: 100,
        });
      } else if (
        rule.mode === 'fixed_count' ||
        rule.mode === 'fixed_bracket' ||
        rule.mode === 'pool_heads'
      ) {
        range(out, `${at}.config.advancementRule.count`, rule.count, { min: 1 });
      }
      // Ex aequo à la barre (ADR-0040, 'barrage' : ADR-0049)
      const ties = tiesIssue((rule as { ties?: unknown }).ties);
      if (ties) out.push({ field: `${at}.config.advancementRule.ties`, message: ties });
    }
  }
  if (node.type === 'direct_elimination' && c.bracketSizeOverride !== undefined) {
    const n = c.bracketSizeOverride;
    if (!isInt(n) || n < 2 || (n & (n - 1)) !== 0) {
      out.push({ field: `${at}.config.bracketSizeOverride`, message: 'puissance de 2 attendue' });
    }
  }
}

/**
 * `sizeMin` : borne basse des poules de la formule v1. Adossée à une formule v2 (`formula`), la v1
 * n'est qu'un miroir : la borne par tour (tour en vagues : 2) est jugée sur la v2.
 */
function checkCustomFormula(out: FormulaIssue[], f: CustomFormulaConfig, sizeMin: number) {
  if (f.version !== 1) out.push({ field: 'customFormula.version', message: 'version 1 attendue' });
  if (!Array.isArray(f.phases) || f.phases.length === 0) {
    out.push({ field: 'customFormula.phases', message: 'au moins une phase' });
    return;
  }
  f.phases.forEach((node, i) => checkPhase(out, node, i, sizeMin));
  const ids = f.phases.map(p => p?.id);
  if (new Set(ids).size !== ids.length) {
    out.push({ field: 'customFormula.phases', message: 'identifiants de phase en double' });
  }
}

/**
 * Écarts de la formule. `fields` : seuls les réglages modifiés sont jugés (une épreuve 2.0 aux
 * réglages anciens hors bornes reste modifiable pour le reste, ADR-0012) ; absent : tout.
 */
export function validateFormulaSettings(
  settings: Partial<CompetitionSettings>,
  fields?: ReadonlyArray<keyof CompetitionSettings>,
  scope: FormulaScope = {}
): FormulaIssue[] {
  const out: FormulaIssue[] = [];
  const s = settings;
  const scoreLimits = maxScoreLimits(scope);
  range(out, 'defaultPoolMaxScore', s.defaultPoolMaxScore, scoreLimits.pool);
  range(out, 'defaultTableMaxScore', s.defaultTableMaxScore, scoreLimits.table);
  range(out, 'defaultPoolTimerSeconds', s.defaultPoolTimerSeconds, FORMULA_LIMITS.timerSeconds);
  range(out, 'defaultTableTimerSeconds', s.defaultTableTimerSeconds, FORMULA_LIMITS.timerSeconds);
  range(out, 'restTimeSeconds', s.restTimeSeconds, { min: 0, max: 3600 });
  // Tour Quest sans poules préliminaires (Tour Quest → Tableau) : zéro tour de poules (ADR-0036,
  // amendée le 2026-11-30, PR 2 ; brique de la formule, ou ancien `questConfig`)
  const questOnly =
    s.formula?.phases.some(p => p.kind === 'quest') ||
    (!s.formula && s.questConfig?.enabled && !s.questConfig.hasPreliminaryPools);
  range(
    out,
    'poolRounds',
    s.poolRounds,
    questOnly ? { ...FORMULA_LIMITS.poolRounds, min: 0 } : FORMULA_LIMITS.poolRounds
  );
  if (s.poolRoundQualifiers !== undefined) {
    s.poolRoundQualifiers.forEach((n, i) =>
      range(out, `poolRoundQualifiers[${i}]`, n, { min: 0, max: 10000 })
    );
    if (isInt(s.poolRounds) && s.poolRoundQualifiers.length > Math.max(0, s.poolRounds - 1)) {
      out.push({
        field: 'poolRoundQualifiers',
        message: 'plus de valeurs que de tours suivants',
      });
    }
  }
  if (s.poolBoutOrder !== undefined && !POOL_BOUT_ORDERS.includes(s.poolBoutOrder)) {
    out.push({
      field: 'poolBoutOrder',
      message: `valeur attendue : ${POOL_BOUT_ORDERS.join(', ')}`,
    });
  }
  // Tour en vagues : poules de 2 à 10 tireurs (borne basse 2 pour ce seul ordre)
  const sizeLimits = wavesSizeBounds(s.poolBoutOrder) ?? FORMULA_LIMITS.poolSize;
  range(out, 'poolSizeMin', s.poolSizeMin, sizeLimits);
  range(out, 'poolSizeMax', s.poolSizeMax, sizeLimits);
  if (isInt(s.poolSizeMin) && isInt(s.poolSizeMax) && s.poolSizeMax < s.poolSizeMin) {
    out.push({ field: 'poolSizeMax', message: 'inférieur à la taille minimum' });
  }
  range(out, 'defaultRanking', s.defaultRanking, { min: 0 });
  range(out, 'minTeamSize', s.minTeamSize, { min: 1 });
  range(out, 'teamReserveCount', s.teamReserveCount, { min: 0 });
  range(out, 'teamRelayStepSize', s.teamRelayStepSize, { min: 1 });
  if (s.questConfig?.enabled) {
    range(out, 'questConfig.qualifiersCount', s.questConfig.qualifiersCount, { min: 2 });
    range(out, 'questConfig.fightsPerFencer', s.questConfig.fightsPerFencer, { min: 1 });
  }
  if (s.customFormula !== undefined) {
    const mirror = s.formula !== undefined;
    checkCustomFormula(
      out,
      s.customFormula,
      mirror ? FORMULA_LIMITS.poolSizeWaves.min : FORMULA_LIMITS.poolSize.min
    );
  }
  if (!fields) return out;
  const judged = new Set<string>(fields as readonly string[]);
  // poolRoundQualifiers dépend de poolRounds : changer l'un juge l'autre
  if (judged.has('poolRounds')) judged.add('poolRoundQualifiers');
  if (judged.has('poolSizeMin')) judged.add('poolSizeMax');
  return out.filter(i => judged.has(i.field.split(/[.[]/)[0]));
}
