/**
 * BPM - Escrime - Moteur de calcul d'un `RulesProfile` (docs/adr/0125 § 1, § 2). Les trois profils
 * publiés gardent `performanceScore.ts` : ce moteur ne les lit jamais.
 * Licensed under GPL-3.0
 */

import type { ArtisticProgram } from '../artisticState';
import type { BallotStatus } from '../artistic.types';
import { ArtisticConfigError } from '../profiles';
import { extremeIndexes, mean } from '../scoreMath';
import { TIMING_PENALTY_ROUNDING_UNCONFIRMED } from '../timing';
import { assertRulesProfile, programsOfRules } from './rulesInvariants';
import { scoreRulesComponent } from './rulesJudge';
import { rulesBonusOf, rulesDeductionsOf, type RulesDeductionLine } from './rulesSanctions';
import type {
  RulesAppliesTo,
  RulesBallot,
  RulesComponent,
  RulesProfile,
  RulesSanction,
} from './rulesProfile.types';

/** Options de l'épreuve. */
export interface RulesConfig {
  readonly dropExtremes?: boolean;
  /** Aucun mode n'offre N3 : `true` est refusé. */
  readonly n3Enabled?: boolean;
}

export interface RulesJudgeScore {
  readonly judgeId: string;
  readonly status: BallotStatus;
  readonly missing: readonly string[];
  readonly components: Readonly<Record<string, number | null>>;
  readonly total: number | null;
}

export interface RulesProgramScore {
  readonly program: ArtisticProgram;
  readonly judges: readonly RulesJudgeScore[];
  /** Juges écartés : de la note du programme, ou d'une composante (`perComponent`). */
  readonly dropped: readonly { readonly judgeId: string; readonly componentId: string | null }[];
  readonly components: Readonly<Record<string, number | null>>;
  readonly score: number | null;
}

export interface RulesPerformanceScore {
  readonly status: BallotStatus | 'eliminated';
  readonly provisional: boolean;
  readonly programs: readonly RulesProgramScore[];
  /** Moyenne du jury par composante, tous programmes. */
  readonly components: Readonly<Record<string, number | null>>;
  /** Note combinée du jury, avant toute déduction. */
  readonly combined: number | null;
  readonly deductions: readonly RulesDeductionLine[];
  /** Points déduits, exprimés sur l'échelle de la note finale. */
  readonly penalty: number;
  readonly bonus: number;
  readonly final: number | null;
}

type ComponentValues = Readonly<Record<string, number | null>>;

/** Combine les composantes d'un programme : somme des poids, ou moyenne en classique. */
function combine(
  profile: RulesProfile,
  components: readonly RulesComponent[],
  values: ComponentValues
): number | null {
  const nums = components.map(c => values[c.id]).filter((v): v is number => v !== null);
  if (nums.length < components.length) return null;
  return profile.combination.formula === 'classicalTwoPrograms'
    ? mean(nums)
    : nums.reduce((a, b) => a + b, 0);
}

function scoreJudge(
  profile: RulesProfile,
  components: readonly RulesComponent[],
  ballot: RulesBallot
): RulesJudgeScore {
  const results = components.map(c => ({ id: c.id, ...scoreRulesComponent(profile, c, ballot) }));
  const values = Object.fromEntries(results.map(r => [r.id, r.value]));
  const total = combine(profile, components, values);
  return {
    judgeId: ballot.judgeId,
    status: total === null ? 'incomplete' : 'complete',
    missing: results.flatMap(r => r.missing),
    components: values,
    total,
  };
}

function scoreProgram(
  profile: RulesProfile,
  config: RulesConfig,
  program: ArtisticProgram,
  ballots: readonly RulesBallot[]
): RulesProgramScore {
  const components = profile.components.filter(c => c.program === program);
  const judges = ballots
    .filter(b => (b.program ?? 'single') === program)
    .map(b => scoreJudge(profile, components, b));
  if (judges.length === 0 || judges.some(j => j.status === 'incomplete')) {
    const none = Object.fromEntries(components.map(c => [c.id, null]));
    return { program, judges, dropped: [], components: none, score: null };
  }
  const { extremesRemovalAllowed, minJudgesForExtremes, extremesStage } = profile.jury;
  const extremes = (pick: (j: RulesJudgeScore) => number | null) =>
    config.dropExtremes === true && extremesRemovalAllowed
      ? extremeIndexes(
          judges.map(j => pick(j) ?? 0),
          minJudgesForExtremes
        )
      : [];
  const onCombined = extremesStage === 'onCombined' ? extremes(j => j.total) : [];
  const dropped = onCombined.map(i => ({
    judgeId: judges[i].judgeId,
    componentId: null as string | null,
  }));
  const means: Record<string, number | null> = {};
  for (const c of components) {
    const drop = extremesStage === 'perComponent' ? extremes(j => j.components[c.id]) : onCombined;
    if (extremesStage === 'perComponent')
      dropped.push(...drop.map(i => ({ judgeId: judges[i].judgeId, componentId: c.id })));
    means[c.id] = mean(
      judges.filter((_, i) => !drop.includes(i)).map(j => j.components[c.id] as number)
    );
  }
  // Moyenne des notes combinées = combinaison des moyennes : les deux formules sont linéaires
  return {
    program,
    judges,
    dropped,
    components: means,
    score: combine(profile, components, means),
  };
}

function isProvisional(
  profile: RulesProfile,
  dropped: boolean,
  deductions: readonly RulesDeductionLine[]
): boolean {
  if (TIMING_PENALTY_ROUNDING_UNCONFIRMED && deductions.some(d => d.timed)) return true;
  return profile.unconfirmedRules.some(topic => {
    if (topic === 'category_limits' || topic === 'jury_size') return false;
    if (topic === 'extremes_removal') return dropped;
    if (topic === 'timing_penalty_rounding') return deductions.some(d => d.timed);
    return true;
  });
}

const floor = (value: number, zero: boolean) => (zero ? Math.max(0, value) : value);

/** Note d'une prestation : jury, combinaison, sanctions validées, bonus ; tout est explicable. */
export function scoreRulesPerformance(
  profile: RulesProfile,
  config: RulesConfig,
  ballots: readonly RulesBallot[],
  sanctions: readonly RulesSanction[] = [],
  grantedBonuses: readonly string[] = []
): RulesPerformanceScore {
  if (config.n3Enabled === true) throw new ArtisticConfigError('n3_not_allowed');
  assertRulesProfile(profile);
  const programs = programsOfRules(profile).map(p => scoreProgram(profile, config, p, ballots));
  const scores = programs.map(p => p.score).filter((v): v is number => v !== null);
  // Deux programmes classiques : leur moyenne ; ailleurs (passages du Kata), la somme des poids
  const average = profile.combination.formula === 'classicalTwoPrograms' ? programs.length : 1;
  const combined =
    scores.length === programs.length ? scores.reduce((a, b) => a + b, 0) / average : null;
  const deductions = rulesDeductionsOf(profile, sanctions);
  const sumOf = (appliesTo: RulesAppliesTo) =>
    deductions.filter(d => d.appliesTo === appliesTo).reduce((a, d) => a + d.points, 0);
  const bonus = rulesBonusOf(profile, grantedBonuses);
  const { finalDivisor, combinedFloorZero, finalFloorZero } = profile.combination;
  const divisor = finalDivisor ?? 1;
  const eliminated = deductions.some(d => d.eliminated);
  const status = eliminated ? 'eliminated' : combined === null ? 'incomplete' : 'complete';
  const final =
    status === 'complete' && combined !== null
      ? floor(
          floor(combined - sumOf('combined'), combinedFloorZero) / divisor - sumOf('final') + bonus,
          finalFloorZero
        )
      : null;
  return {
    status,
    provisional: isProvisional(profile, config.dropExtremes === true, deductions),
    programs,
    components: Object.assign({}, ...programs.map(p => p.components)),
    combined,
    deductions,
    penalty: sumOf('combined') / divisor + sumOf('final'),
    bonus,
    final,
  };
}
