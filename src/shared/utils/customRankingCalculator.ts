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
import { poolRoundBlock } from '../domain/pools/poolRoundFeasibility';
import {
  plateMatchCount,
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

/**
 * Poules approchées d'un tour impossible à répartir entre `min` et `max` (docs/adr/0041, amendée
 * le 2026-12-14) : le plus petit nombre de poules de `max` au plus, tailles égales à un près ;
 * une poule unique sous `min`
 */
function approxPoolSizes(fencerCount: number, min: number, max: number): number[] {
  if (fencerCount <= 0) return [];
  if (fencerCount < min) return [fencerCount];
  const poolCount = Math.ceil(fencerCount / Math.max(2, max));
  const base = Math.floor(fencerCount / poolCount);
  const remainder = fencerCount % poolCount;
  return Array.from({ length: poolCount }, (_, k) => (k < remainder ? base + 1 : base));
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

type SimulationEntry = NonNullable<SimulationPhaseEntries['entries']>[number];

/**
 * Plage de rangs réellement présents d'une entrée (docs/adr/0048, « entrées directes réellement
 * présentes ») : bornée par l'effectif classé de sa source, le rang d'entrée de l'épreuve
 * (`fencerCount`) ou le classement de la phase désignée (`ranked`, ses tireurs simulés) ;
 * undefined : source pas encore simulée, plage prise telle quelle. Vide : [from, from - 1].
 */
function entryRange(
  e: SimulationEntry,
  fencerCount: number,
  ranked: number | undefined
): [number, number] {
  const available = e.from === 'initial' ? fencerCount : ranked;
  const end = e.ranks.to ?? available ?? e.ranks.from - 1;
  const to = available !== undefined ? Math.min(end, available) : end;
  return [e.ranks.from, Math.max(e.ranks.from - 1, to)];
}

const rangeSize = ([from, to]: [number, number]) => Math.max(0, to - from + 1);

/**
 * Entrants de chaque phase avec les entrées directes (docs/adr/0048) : `reserved` (rang
 * d'entrée réservé aux phases suivantes, retiré du premier tour), et par phase les entrées
 * directes présentes (`direct`), les qualifiés de la phase précédente qui ne la jouent pas
 * (`fromPrev` : entrées d'une phase suivante tirées de la précédente) et les rangs de la phase
 * qui rejoignent directement une phase suivante (`kept` : jamais éliminés par sa coupe).
 * `ranked` : tireurs classés de chaque phase déjà simulée, par identifiant.
 */
function entryPlan(
  formula: CustomFormulaConfig,
  fencerCount: number,
  ranked: ReadonlyMap<string, number>
) {
  const sim = (i: number) => (formula.phases[i]?.config ?? {}) as SimulationPhaseEntries;
  const entriesFrom = (from: number) =>
    formula.phases.slice(from).flatMap((_, k) => sim(from + k).entries ?? []);
  const range = (e: SimulationEntry) => entryRange(e, fencerCount, ranked.get(e.from));
  const sizeOf = (list: SimulationEntry[]) => list.reduce((n, e) => n + rangeSize(range(e)), 0);
  const reserved = sizeOf(entriesFrom(1).filter(e => e.from === 'initial'));
  const direct = (i: number) => sizeOf(sim(i).entries ?? []);
  const fromPrev = (i: number) =>
    i === 0 ? 0 : sizeOf(entriesFrom(i).filter(e => e.from === formula.phases[i - 1].id));
  const kept = (i: number) =>
    entriesFrom(i + 1)
      .filter(e => e.from === formula.phases[i].id)
      .map(range);
  return { sim, reserved, direct, fromPrev, kept };
}

/**
 * Tireurs qui continuent après la coupe d'un tour de poules : les `qualified` premiers, plus les
 * rangs qui rejoignent directement une phase suivante (jamais éliminés, docs/adr/0048)
 */
function survivorsOf(qualified: number, entrants: number, kept: [number, number][]): number {
  const ranks = new Set<number>();
  for (const [from, to] of kept)
    for (let r = Math.max(from, qualified + 1); r <= Math.min(to, entrants); r++) ranks.add(r);
  return qualified + ranks.size;
}

/** Avertissement : tour de poules impossible à répartir (docs/adr/0041, amendée le 2026-12-14) */
const impossibleRound = (round: number, fencers: number, min: number, max: number) =>
  `Tour ${round} : ${fencers} tireurs ne se répartissent pas en poules de ${min} à ${max} — tour impossible à tirer (poules approchées)`;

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
  // Entrées directes (docs/adr/0048) : rang d'entrée réservé aux phases suivantes ; tireurs
  // classés de chaque phase simulée, qui bornent les entrées tirées de son classement
  const ranked = new Map<string, number>();
  const plan = entryPlan(formula, fencerCount, ranked);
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
    ranked.set(node.id, currentFencers);
    // Numéro du tour de poules (1 = 1er), pas l'index de la phase dans la formule
    const round = formula.phases.slice(0, i + 1).filter(p => p.type === 'pool_round').length;
    // Aucun tireur : tous les qualifiés rejoignent directement une phase suivante
    if (currentFencers === 0 && i > 0 && node.type !== 'classification') {
      // Tour de poules après le premier sans tireur : sous sizeMin, impossible à tirer
      // (docs/adr/0041, amendée le 2026-12-14)
      if (node.type === 'pool_round' && round > 1) {
        const cfg = node.config as CustomPoolRoundConfig;
        warnings.push(impossibleRound(round, 0, cfg.minPoolSize, cfg.maxPoolSize));
      }
      phases.push({
        phaseIndex: i,
        type: node.type,
        inputFencers: 0,
        matchCount: 0,
        skipped: true,
      });
      continue;
    }

    if (node.type === 'pool_round') {
      const cfg = node.config as CustomPoolRoundConfig;
      // Tour après le premier impossible à répartir (docs/adr/0041, amendée le 2026-12-14) :
      // tirage bloqué à l'écran ; poules approchées pour des matchs et une durée plausibles.
      // Le premier tour se tire toujours, en poule unique au besoin (o.118.4)
      const block =
        round > 1 ? poolRoundBlock(currentFencers, cfg.minPoolSize, cfg.maxPoolSize) : null;
      const poolSizes = block
        ? approxPoolSizes(currentFencers, cfg.minPoolSize, cfg.maxPoolSize)
        : calcPoolSizes(currentFencers, cfg.minPoolSize, cfg.maxPoolSize);
      if (block)
        warnings.push(impossibleRound(round, currentFencers, cfg.minPoolSize, cfg.maxPoolSize));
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
          `Tour ${round} : poule de ${Math.min(...poolSizes)} tireurs (min recommandé : ${MIN_POOL_SIZE_WARNING})`
        );
      }

      const advancingCount = calcAdvancingCount(currentFencers, cfg.advancementRule, phases, i);
      // Moins de 4 qualifiés vers une phase de combat (ADR-0041)
      const next = formula.phases[i + 1];
      if (next && next.type !== 'classification' && advancingCount < MIN_QUALIFIED_WARNING) {
        warnings.push(
          `Tour ${round} : moins de ${MIN_QUALIFIED_WARNING} qualifiés (${advancingCount})`
        );
      }

      // Rangs qui rejoignent directement une phase suivante : jamais éliminés (docs/adr/0048)
      const survivors = survivorsOf(advancingCount, currentFencers, plan.kept(i));

      phases.push({
        phaseIndex: i,
        type: 'pool_round',
        inputFencers: currentFencers,
        poolCount: poolSizes.length,
        poolSizes,
        matchCount,
        advancingFencers: survivors,
      });

      totalMatches += matchCount;
      totalMinutes += phaseMinutes;
      currentFencers = survivors;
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
      // Consolante (docs/adr/0078) : éliminés de la poule juste avant, perdants du premier tour
      const prev = phases[phases.length - 1];
      const poolOut =
        prev?.type === 'pool_round' ? prev.inputFencers - (prev.advancingFencers ?? 0) : 0;
      const plateMatches = cfg.plate
        ? plateMatchCount(cfg.plate, currentFencers, bracketSize, poolOut)
        : 0;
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
        matchCount: realMatchCount + plateMatches,
        ...(stopAt ? { advancingFencers: Math.min(currentFencers, stopAt) } : {}),
      });

      totalMatches += realMatchCount + plateMatches;
      totalMinutes += (realMatchCount + plateMatches) * minutesPerMatch;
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
