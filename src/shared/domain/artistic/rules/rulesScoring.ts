/**
 * BPM - Escrime - Règlement générique posé sur une épreuve (docs/adr/0125 § 5) : règlement figé du
 * journal ou officiel du dépôt, barème de la feuille de juge, motifs de carton et note, dans la
 * forme des profils publiés. Seul un règlement notable de bout en bout se pose.
 * Licensed under GPL-3.0
 */

import type { PerformanceState, PerformanceStanding, StoredBallot } from '../artisticState';
import type {
  ArtisticConfig,
  ArtisticProfile,
  JudgeScore,
  PhraseDifficulty,
  RankedPerformance,
  TieReason,
} from '../artistic.types';
import { groupIncidents, OTHER_REASON, type PenaltyReason } from '../incidents';
import { getOfficialRules, OFFICIAL_RULES_PROFILES } from './officialRules';
import { rankRulesPerformances } from './rulesRanking';
import {
  scoreRulesPerformance,
  type RulesPerformanceScore,
  type RulesProgramScore,
} from './rulesScore';
import type {
  AdditiveGridComponent,
  PerUnitGridComponent,
  RulesBallot,
  RulesCriterion,
  RulesProfile,
  RulesSanction,
  RulesTieBreak,
  UnconfirmedRulesTopic,
} from './rulesProfile.types';

const DIFFICULTIES: readonly PhraseDifficulty[] = ['simple', 'complex', 'advanced'];
/** Note maximale acceptée par le contrat des bulletins. */
const MAX_MARK = 100;

const phraseGrids = (rules: RulesProfile) =>
  rules.components.filter((c): c is PerUnitGridComponent => c.kind === 'perUnitGrid');
const artisticGrid = (rules: RulesProfile) =>
  rules.components.find((c): c is AdditiveGridComponent => c.kind === 'additiveGrid');

const classesOf = (rules: RulesProfile) =>
  rules.units.kind === 'declaredPhrases' ? rules.units.classes : [];

const enterable = (c: RulesCriterion) => c.input.kind !== 'levels' && c.max <= MAX_MARK;

/**
 * La saisie, la délibération et les feuilles existantes savent-elles noter ce règlement sans rien
 * perdre ? Aujourd'hui : deux programmes, une note par phrase, trois difficultés, phrase manquante à
 * zéro, nombre de phrases libre, ni pénalité à formule, ni bonus, ni diviseur, deux décimales.
 */
export function isScorableRules(rules: RulesProfile): boolean {
  const grid = artisticGrid(rules);
  const classes = classesOf(rules);
  return (
    rules.mode === 'classical' &&
    rules.units.kind === 'declaredPhrases' &&
    classes.length === DIFFICULTIES.length &&
    DIFFICULTIES.every(d => classes.some(c => c.id === d)) &&
    rules.units.minPhrases === null &&
    rules.units.maxPhrases === null &&
    rules.units.missedPhrase === 'scoreZero' &&
    phraseGrids(rules).every(c => c.criteria.length === 1 && enterable(c.criteria[0])) &&
    grid !== undefined &&
    grid.per === 'performance' &&
    grid.criteria.every(enterable) &&
    rules.jury.extremesStage === 'onCombined' &&
    rules.formulaPenalties.length === 0 &&
    rules.bonuses.length === 0 &&
    rules.allowOtherReason &&
    rules.combination.finalDivisor === null &&
    rules.combination.displayDecimals === 2
  );
}

/** Officiels génériques proposés à la création d'une épreuve. */
export const scorableOfficialRules = (): RulesProfile[] =>
  OFFICIAL_RULES_PROFILES.filter(isScorableRules);

/** Règlement générique de l'épreuve ; absent : profil publié (docs/adr/0125 § 2). */
export function rulesOf(config: ArtisticConfig): RulesProfile | undefined {
  const rules = config.rules ?? getOfficialRules(config.profileId);
  return rules && isScorableRules(rules) ? rules : undefined;
}

export interface MarkScale {
  readonly max: number;
  readonly step?: number;
}

export interface CriterionScale extends MarkScale {
  readonly id: string;
  /** Libellé du règlement personnalisé ; absent : libellé traduit. */
  readonly label?: string;
}

/** Barème d'un règlement générique, à la forme d'un profil publié. */
export interface RulesScale extends Omit<ArtisticProfile, 'unconfirmed' | 'tieBreakers'> {
  readonly unconfirmed: readonly UnconfirmedRulesTopic[];
  readonly phraseMarks: { readonly technique: MarkScale; readonly free: MarkScale };
  readonly criteria: readonly CriterionScale[];
  /** Règlement personnalisé seulement : libellés des classes de phrases et révision figée. */
  readonly difficultyLabels?: Readonly<Record<PhraseDifficulty, string>>;
  readonly revision?: number;
}

function scaleOf({ max, input }: RulesCriterion): MarkScale {
  if (input.kind === 'integer') return { max, step: 1 };
  return input.kind === 'step' ? { max, step: input.step } : { max };
}

const byDifficulty = <T>(
  rules: RulesProfile,
  pick: (c: { label: string; coefficient: number }) => T
) => Object.fromEntries(classesOf(rules).map(c => [c.id, pick(c)])) as Record<PhraseDifficulty, T>;

export function rulesScaleOf(rules: RulesProfile, revision?: number): RulesScale {
  const technique = phraseGrids(rules).find(c => c.program === 'technique')!.criteria[0];
  const free = phraseGrids(rules).find(c => c.program === 'free')!.criteria[0];
  const criteria = artisticGrid(rules)!.criteria;
  const own = !rules.builtin;
  return {
    id: rules.id,
    version: String(revision ?? 1),
    discipline: 'classical',
    scoreFormulaId: 'classical_two_programs',
    label: rules.name,
    source: rules.source,
    allowsN3: false,
    difficultyCoefficients: byDifficulty(rules, c => c.coefficient),
    phraseMax: Math.max(technique.max, free.max),
    artisticCriteria: criteria.map(c => c.id),
    artisticCriterionMax: Math.max(...criteria.map(c => c.max)),
    bonusEnabled: false,
    extremesRemovalAllowed: rules.jury.extremesRemovalAllowed,
    minJudgesForExtremes: rules.jury.minJudgesForExtremes,
    unconfirmed: rules.unconfirmedRules,
    phraseMarks: { technique: scaleOf(technique), free: scaleOf(free) },
    criteria: criteria.map(c => ({
      id: c.id,
      ...scaleOf(c),
      ...(own ? { label: c.label } : {}),
    })),
    ...(own ? { difficultyLabels: byDifficulty(rules, c => c.label) } : {}),
    ...(own && revision !== undefined ? { revision } : {}),
  };
}

export interface LabelledReason extends PenaltyReason {
  /** Libellé du règlement personnalisé ; absent : libellé traduit. */
  readonly label?: string;
}

/** Motifs ouverts par le règlement : pénalités fixes, cartons actifs, motif libre. */
export function rulesReasonsOf(rules: RulesProfile): LabelledReason[] {
  return [
    ...rules.fixedPenalties.map(p => ({
      code: p.id,
      label: p.label,
      color: 'yellow' as const,
      points: p.points,
      eliminates: false,
    })),
    ...rules.cards.flatMap(c =>
      !c.enabled || c.effect.kind === 'formula'
        ? []
        : [
            {
              code: c.id,
              label: c.label,
              color: c.color,
              points: c.effect.kind === 'points' ? c.effect.points : null,
              eliminates: c.effect.kind === 'elimination',
            },
          ]
    ),
    { code: OTHER_REASON, color: 'yellow' as const, points: null, eliminates: false },
  ];
}

function toBallot(rules: RulesProfile, b: StoredBallot): RulesBallot {
  const criterion = phraseGrids(rules).find(c => c.program === b.program)?.criteria[0].id ?? '';
  return {
    judgeId: b.judgeId,
    program: b.program,
    phrases: b.phrases.map(p => ({
      phraseId: p.phraseId,
      classId: p.difficulty,
      marks: { [criterion]: p.mark },
      missing: p.missing,
    })),
    criteria: { [artisticGrid(rules)!.id]: b.criteria },
  };
}

/** Décisions du jury : motif de l'incident, ou motif libre pour une décision manuelle. */
function sanctionsOf(perf: PerformanceState): RulesSanction[] {
  const reasons = new Map(
    groupIncidents(perf.penaltyReports, new Map()).map(i => [i.incidentId, i.reason])
  );
  return perf.penalties.map(d => ({
    decisionId: d.id,
    reason: reasons.get(d.id) ?? OTHER_REASON,
    points: d.points,
    eliminated: d.eliminated,
  }));
}

function programOf(rules: RulesProfile, score: RulesProgramScore) {
  const technical = phraseGrids(rules).find(c => c.program === score.program)!.id;
  const artistic = artisticGrid(rules)!.id;
  const judges = score.judges.map((j): JudgeScore => ({
    judgeId: j.judgeId,
    status: j.status,
    missing: j.missing,
    n1: j.components[technical] ?? null,
    n2: j.components[artistic] ?? null,
    total: j.total,
  }));
  return {
    judges,
    dropped: score.dropped.map(d => d.judgeId),
    score: score.score,
    meanTechnical: score.components[technical] ?? null,
  };
}

function tieReasonOf(rules: RulesProfile, tieBreak: RulesTieBreak): TieReason {
  if (tieBreak.kind === 'noPenalty') return 'no_penalty';
  if (tieBreak.kind === 'lowestPenaltyPoints') return 'lowest_penalty';
  if (tieBreak.kind === 'juryDecision') return 'jury';
  const component = rules.components.find(c => c.id === tieBreak.componentId);
  if (component?.kind === 'additiveGrid') return 'n2';
  return component?.program === 'free' ? 'free_technical' : 'technical';
}

/** Notes et classement des prestations d'une épreuve à règlement générique. */
export function rulesStandingsOf(
  rules: RulesProfile,
  config: ArtisticConfig,
  performances: readonly PerformanceState[]
): { performances: PerformanceStanding[]; ranking: RankedPerformance[] } {
  const scored = performances.map(perf => ({
    id: perf.performanceId,
    score: scoreRulesPerformance(
      rules,
      { dropExtremes: config.dropExtremes, n3Enabled: config.n3Enabled },
      perf.ballots.map(b => toBallot(rules, b)),
      sanctionsOf(perf)
    ),
  }));
  return {
    performances: scored.map(({ id, score }) => standingOf(rules, id, score)),
    ranking: rankRulesPerformances(rules, scored).map(({ tieBreak, ...r }) => ({
      ...r,
      ...(tieBreak ? { tieReason: tieReasonOf(rules, tieBreak) } : {}),
    })),
  };
}

function standingOf(
  rules: RulesProfile,
  performanceId: string,
  score: RulesPerformanceScore
): PerformanceStanding {
  const [technique, free] = score.programs.map(p => programOf(rules, p));
  return {
    performanceId,
    score: {
      status: score.status,
      provisional: score.provisional,
      judges: [...technique.judges, ...free.judges],
      dropped: [...technique.dropped, ...free.dropped],
      meanTotal: score.combined,
      meanN1: technique.score,
      meanN2: score.components[artisticGrid(rules)!.id] ?? null,
      penalty: score.penalty,
      final: score.final,
    },
    technique,
    free,
  };
}
