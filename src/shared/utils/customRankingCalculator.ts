/**
 * BPM - Escrime - Moteur de classement pour formule personnalisée
 * Utilisé exclusivement pour l'arme CUSTOM — les armes standard (E/F/S/L)
 * continuent d'utiliser calculatePoolRanking / calculatePoolRankingQuest.
 */

import {
  AdvancementRule,
  CustomDEConfig,
  CustomFormulaConfig,
  CustomPoolRoundConfig,
  FormulaPhaseSimulation,
  FormulaSimulation,
  Match,
  MatchStatus,
  Pool,
  PoolRanking,
  RankingCriterion,
} from '../types';

import { FencerStatus } from '../types';
import { calculateFencerPoolStats } from '../domain/pools/poolStats';
import { referenceDuration, type DurationSources } from '../domain/durations/matchDurations';
import { POOL_ROUNDS_WARNING } from '../domain/formula/formulaDraft';
import {
  tableauMatchCount,
  type SimulationTableauPlaces,
} from '../domain/tableau/tableauMatchCount';

// ============================================================================
// Règle d'avancement
// ============================================================================

export function resolveAdvancement(
  ranking: PoolRanking[],
  rule: AdvancementRule
): { advanced: PoolRanking[]; eliminated: PoolRanking[] } {
  const eligible = ranking.filter(
    r =>
      r.fencer.status !== FencerStatus.EXCLUDED &&
      r.fencer.status !== FencerStatus.FORFAIT &&
      r.fencer.status !== FencerStatus.ABANDONED
  );

  let cutoff: number;

  switch (rule.mode) {
    case 'all':
      cutoff = eligible.length;
      break;
    case 'percentage':
      cutoff = Math.round(eligible.length * ((rule.percentage ?? 80) / 100));
      break;
    case 'fixed_count':
    case 'pool_heads':
      // Têtes de poule : sans accès aux poules ici, `count` premiers du classement
      cutoff = Math.min(rule.count ?? eligible.length, eligible.length);
      break;
    case 'fixed_bracket': {
      // Arrondir au prochain tableau inférieur ou égal
      const sizes = [2, 4, 8, 16, 32, 64, 128, 256];
      const target = rule.count ?? eligible.length;
      cutoff = sizes.filter(s => s <= target).pop() ?? 2;
      break;
    }
    case 'pool_winner':
      // Sans accès aux poules ici, utiliser count comme nombre de poules attendu
      cutoff = rule.count ?? eligible.length;
      break;
    default:
      cutoff = eligible.length;
  }

  const advanced = eligible.slice(0, cutoff);
  const eliminated = [
    ...eligible.slice(cutoff),
    ...ranking.filter(
      r =>
        r.fencer.status === FencerStatus.EXCLUDED ||
        r.fencer.status === FencerStatus.FORFAIT ||
        r.fencer.status === FencerStatus.ABANDONED
    ),
  ];

  return { advanced, eliminated };
}

// ============================================================================
// Simulation de formule (pure, sans effets de bord)
// ============================================================================

function calcPoolSizes(fencerCount: number, min: number, max: number): number[] {
  if (fencerCount <= 0) return [];
  const clampedMin = Math.max(2, min);
  const clampedMax = Math.max(clampedMin, max);

  // Chercher le nombre de poules optimal
  for (let poolCount = Math.ceil(fencerCount / clampedMax); poolCount <= fencerCount; poolCount++) {
    const base = Math.floor(fencerCount / poolCount);
    const remainder = fencerCount % poolCount;
    if (base >= clampedMin) {
      const sizes: number[] = [];
      for (let i = 0; i < poolCount; i++) {
        sizes.push(i < remainder ? base + 1 : base);
      }
      return sizes;
    }
  }
  return [fencerCount]; // fallback: une seule poule
}

function calcPoolMatchCount(poolSizes: number[]): number {
  return poolSizes.reduce((sum, size) => sum + (size * (size - 1)) / 2, 0);
}

function calcBracketSize(fencerCount: number, override?: number): number {
  if (override) return override;
  const sizes = [2, 4, 8, 16, 32, 64, 128, 256];
  return sizes.find(s => s >= fencerCount) ?? 256;
}

function calcAdvancingCount(
  eligible: number,
  rule: AdvancementRule,
  phases: FormulaPhaseSimulation[],
  phaseIndex: number
): number {
  switch (rule.mode) {
    case 'all':
      return eligible;
    case 'percentage':
      return Math.round(eligible * ((rule.percentage ?? 80) / 100));
    case 'fixed_count':
    case 'pool_heads':
      return Math.min(rule.count ?? eligible, eligible);
    case 'fixed_bracket': {
      const sizes = [2, 4, 8, 16, 32, 64, 128, 256];
      const target = rule.count ?? eligible;
      // Trouver le prochain nœud DE pour savoir quelle taille tableau viser
      const nextDE = phases.slice(phaseIndex + 1).find(p => p.type === 'direct_elimination');
      if (nextDE?.bracketSize) return nextDE.bracketSize;
      return sizes.filter(s => s <= target).pop() ?? 2;
    }
    case 'pool_winner':
      return rule.count ?? eligible;
  }
}

/** Minutes par match, depuis la source unique des durées (#1965). */
function estimateMatchDuration(
  weapon: string,
  phase: 'pool' | 'tableau',
  maxScore: number,
  timerSeconds: number,
  sources: DurationSources = {}
): number {
  return (
    referenceDuration({ weapon, phase, maxScore }, { ...sources, timerSeconds }).medianMs / 60_000
  );
}

/**
 * Réglages de simulation d'une phase portés par la formule de simulation (simulationFormulaOf) :
 * arrêt du tableau (ADR-0037), entrées directes et effectif cible (docs/adr/0048)
 */
export interface SimulationPhaseEntries {
  stopAt?: number;
  entries?: Array<{ from: string; ranks: { from: number; to?: number } }>;
  target?: number;
}

/** Tireurs d'une plage d'entrée ; rang d'entrée sans borne : jusqu'au dernier inscrit */
const entrySize = (
  e: NonNullable<SimulationPhaseEntries['entries']>[number],
  fencerCount: number
): number =>
  e.ranks.to !== undefined
    ? e.ranks.to - e.ranks.from + 1
    : e.from === 'initial'
      ? Math.max(0, fencerCount - e.ranks.from + 1)
      : 0;

/**
 * Entrants de chaque phase avec les entrées directes (docs/adr/0048) : `reserved` (rang
 * d'entrée réservé aux phases suivantes, retiré du premier tour), et par phase les entrées
 * directes (`direct`) et les qualifiés de la phase précédente qui ne la jouent pas (`fromPrev` :
 * entrées d'une phase suivante tirées de la précédente)
 */
function entryPlan(formula: CustomFormulaConfig, fencerCount: number) {
  const sim = (i: number) => (formula.phases[i]?.config ?? {}) as SimulationPhaseEntries;
  const entriesFrom = (from: number) =>
    formula.phases.slice(from).flatMap((_, k) => sim(from + k).entries ?? []);
  const reserved = entriesFrom(1)
    .filter(e => e.from === 'initial')
    .reduce((n, e) => n + entrySize(e, fencerCount), 0);
  const direct = (i: number) =>
    (sim(i).entries ?? []).reduce((n, e) => n + entrySize(e, fencerCount), 0);
  const fromPrev = (i: number) =>
    i === 0
      ? 0
      : entriesFrom(i)
          .filter(e => e.from === formula.phases[i - 1].id)
          .reduce((n, e) => n + entrySize(e, fencerCount), 0);
  return { sim, reserved, direct, fromPrev };
}

/** Seuils des avertissements de la simulation (ADR-0041) */
const MIN_POOL_SIZE_WARNING = 4;
const MIN_QUALIFIED_WARNING = 4;

export function simulateFormula(
  fencerCount: number,
  formula: CustomFormulaConfig,
  /** Code arme (E, F, S, L, C) : défaut C, durée depuis le chrono et le score */
  weapon = 'C',
  /** Réglages du DT et historique du poste (#1965) ; absent : valeurs par défaut */
  sources: DurationSources = {}
): FormulaSimulation {
  const phases: FormulaPhaseSimulation[] = [];
  const warnings: string[] = [];
  // Entrées directes (docs/adr/0048) : rang d'entrée réservé aux phases suivantes
  const plan = entryPlan(formula, fencerCount);
  let currentFencers = Math.max(0, fencerCount - plan.reserved);
  let totalMatches = 0;
  let totalMinutes = 0;

  for (let i = 0; i < formula.phases.length; i++) {
    const node = formula.phases[i];
    // Entrées directes et effectif cible de la phase (docs/adr/0048)
    const sim = plan.sim(i);
    if (i > 0 && (sim.entries?.length || sim.target !== undefined)) {
      const reached = Math.max(0, currentFencers - plan.fromPrev(i)) + plan.direct(i);
      currentFencers = sim.target !== undefined ? Math.min(sim.target, reached) : reached;
    } else if (i > 0) currentFencers = Math.max(0, currentFencers - plan.fromPrev(i));

    if (node.type === 'pool_round') {
      const cfg = node.config as CustomPoolRoundConfig;
      const poolSizes = calcPoolSizes(currentFencers, cfg.minPoolSize, cfg.maxPoolSize);
      const matchCount = calcPoolMatchCount(poolSizes);
      const minutesPerMatch = estimateMatchDuration(
        weapon,
        'pool',
        cfg.maxScore,
        cfg.timerSeconds,
        sources
      );
      const phaseMinutes = matchCount * minutesPerMatch;

      if (poolSizes.some(s => s < MIN_POOL_SIZE_WARNING)) {
        warnings.push(
          `Tour ${i + 1} : poule de ${Math.min(...poolSizes)} tireurs (min recommandé : ${MIN_POOL_SIZE_WARNING})`
        );
      }

      const advancingCount = calcAdvancingCount(currentFencers, cfg.advancementRule, phases, i);
      // Moins de 4 qualifiés vers une phase de combat (ADR-0041)
      const next = formula.phases[i + 1];
      if (next && next.type !== 'classification' && advancingCount < MIN_QUALIFIED_WARNING) {
        warnings.push(
          `Tour ${i + 1} : moins de ${MIN_QUALIFIED_WARNING} qualifiés (${advancingCount})`
        );
      }

      phases.push({
        phaseIndex: i,
        type: 'pool_round',
        inputFencers: currentFencers,
        poolCount: poolSizes.length,
        poolSizes,
        matchCount,
        advancingFencers: advancingCount,
      });

      totalMatches += matchCount;
      totalMinutes += phaseMinutes;
      currentFencers = advancingCount;
    } else if (node.type === 'direct_elimination') {
      const cfg = node.config as CustomDEConfig & SimulationTableauPlaces;
      const bracketSize = calcBracketSize(currentFencers, cfg.bracketSizeOverride);
      const byes = bracketSize - currentFencers;

      // Plus de la moitié des tireurs exemptés au premier tour (ADR-0041), taille effective
      if (byes > currentFencers / 2) {
        warnings.push(
          `DE : ${byes} exemptions pour ${currentFencers} tireurs (tableau de ${bracketSize}) — plus de la moitié d'exempts au premier tour`
        );
      }

      // Matchs réels : élimination directe sans les exempts (tireurs − 1), petite finale,
      // tableaux de classement de « toutes les places » jusqu'à placesUpTo (docs/adr/0046)
      // Tableau arrêté (ADR-0037) : un match par éliminé jusqu'aux N restants
      const stopAt = sim.stopAt && i < formula.phases.length - 1 ? sim.stopAt : undefined;
      const realMatchCount = stopAt
        ? Math.max(0, currentFencers - stopAt)
        : tableauMatchCount(currentFencers, {
            thirdPlace: !!cfg.thirdPlaceMatch,
            allPlaces: !!cfg.allPlaces,
            ...(cfg.placesUpTo !== undefined ? { placesUpTo: cfg.placesUpTo } : {}),
          });
      const minutesPerMatch = estimateMatchDuration(
        weapon,
        'tableau',
        (node.config as CustomDEConfig).maxScore,
        (node.config as CustomDEConfig).timerSeconds,
        sources
      );

      phases.push({
        phaseIndex: i,
        type: 'direct_elimination',
        inputFencers: currentFencers,
        bracketSize,
        matchCount: realMatchCount,
        ...(stopAt ? { advancingFencers: Math.min(currentFencers, stopAt) } : {}),
      });

      totalMatches += realMatchCount;
      totalMinutes += realMatchCount * minutesPerMatch;
      if (stopAt) currentFencers = Math.min(currentFencers, stopAt);
    } else if (node.type === 'classification') {
      phases.push({
        phaseIndex: i,
        type: 'classification',
        inputFencers: currentFencers,
      });
    }
  }

  // Durée de l'épreuve (ADR-0041)
  const rounds = phases.filter(p => p.type === 'pool_round').length;
  if (rounds > POOL_ROUNDS_WARNING)
    warnings.push(`${rounds} tours de poules : vérifiez la durée de l'épreuve`);

  return {
    phases,
    totalMatches,
    estimatedDurationMinutes: Math.round(totalMinutes),
    warnings,
  };
}
