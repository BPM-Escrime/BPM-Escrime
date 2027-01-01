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
  CellMark,
  JudgeScore,
  Mark,
  PerformanceCategory,
  PhraseDifficulty,
  PhraseMark,
  RankedPerformance,
  TieReason,
} from '../artistic.types';
import type { DeclaredChoreography } from '../choreImport';
import { groupIncidents, OTHER_REASON, type PenaltyReason } from '../incidents';
import { kataOrderOf, normalizeCellMarks, normalizePasses } from '../kataSheet';
import { rawPhraseMark } from './rulesJudge';
import { getOfficialRules, OFFICIAL_RULES_PROFILES } from './officialRules';
import { rawMaxOf } from './rulesInvariants';
import { rankRulesPerformances } from './rulesRanking';
import {
  scoreRulesPerformance,
  type RulesPerformanceScore,
  type RulesProgramScore,
} from './rulesScore';
import type {
  AdditiveGridComponent,
  RulesAppliesTo,
  PerUnitGridComponent,
  RulesBallot,
  RulesCriterion,
  RulesProfile,
  RulesSanction,
  RulesTieBreak,
  SubtractiveComponent,
  UnconfirmedRulesTopic,
} from './rulesProfile.types';

const DIFFICULTIES: readonly PhraseDifficulty[] = ['simple', 'complex', 'advanced'];
/** Note maximale acceptée par le contrat des bulletins. */
const MAX_MARK = 100;

const phraseGrids = (rules: RulesProfile) =>
  rules.components.filter((c): c is PerUnitGridComponent => c.kind === 'perUnitGrid');
const artisticGrid = (rules: RulesProfile) =>
  rules.components.find((c): c is AdditiveGridComponent => c.kind === 'additiveGrid');

const passesOf = (rules: RulesProfile) =>
  rules.components.find((c): c is SubtractiveComponent => c.kind === 'subtractive');
const cellsOf = (rules: RulesProfile) =>
  rules.units.kind === 'fixedCells' ? rules.units.cells : [];

const classesOf = (rules: RulesProfile) =>
  rules.units.kind === 'declaredPhrases' ? rules.units.classes : [];

const enterable = (c: RulesCriterion) => c.input.kind !== 'levels' && c.max <= MAX_MARK;

/** Catégories qu'une prestation peut porter (docs/adr/0088). */
const CATEGORIES: readonly string[] = [
  'duel',
  'battle',
  'ensemble',
] satisfies PerformanceCategory[];
/** Au-delà, un critère de phrase ne tient plus en une rangée de boutons. */
const MAX_CHOICES = 21;
/** Bornes de la feuille d'un Kata : cellules, et passes par cellule. */
const MAX_CELLS = 20;

export interface MarkChoice {
  readonly points: number;
  /** Libellé du niveau ; absent : le nombre suffit. */
  readonly label?: string;
}

/** Notes possibles d'un critère de phrase, dans l'ordre ; `null` : trop nombreuses ou libres. */
export function markChoicesOf({ input, max }: RulesCriterion): readonly MarkChoice[] | null {
  if (input.kind === 'free' || max > MAX_MARK) return null;
  if (input.kind === 'levels') return input.levels.length <= MAX_CHOICES ? input.levels : null;
  const step = input.kind === 'step' ? input.step : 1;
  const count = Math.floor(max / step + 1e-9) + 1;
  if (count > MAX_CHOICES) return null;
  // Arrondi du seul produit : 3 × 0,1 doit rendre 0,3
  return Array.from({ length: count }, (_, i) => ({ points: Number((i * step).toFixed(9)) }));
}

/** Une grille par cellule, notes en nombre fini, aucun chronométrage par passage à perdre. */
function isKataScorable(rules: RulesProfile): boolean {
  const cells = cellsOf(rules);
  const grid = artisticGrid(rules);
  return (
    cells.length > 0 &&
    cells.length <= MAX_CELLS &&
    cells.every(c => c.passCount <= MAX_CELLS) &&
    passesOf(rules) !== undefined &&
    rules.components.length === 2 &&
    grid?.per === 'cell' &&
    grid.criteria.every(c => markChoicesOf(c) !== null) &&
    (grid.connection?.levels.length ?? 0) <= MAX_CHOICES &&
    rules.categories.every(
      c => c.opposition === null && c.timings.every(t => t.minMs === null && t.maxMs === null)
    )
  );
}

/** Trois difficultés, nombre de phrases libre, phrase manquante à zéro, critères par prestation. */
function arePhrasesScorable(rules: RulesProfile): boolean {
  const grid = artisticGrid(rules);
  const classes = classesOf(rules);
  return (
    rules.units.kind === 'declaredPhrases' &&
    classes.length === DIFFICULTIES.length &&
    DIFFICULTIES.every(d => classes.some(c => c.id === d)) &&
    rules.units.minPhrases === null &&
    rules.units.maxPhrases === null &&
    rules.units.missedPhrase === 'scoreZero' &&
    grid?.per === 'performance' &&
    grid.criteria.every(enterable) &&
    rules.jury.extremesStage === 'onCombined' &&
    rules.combination.finalDivisor === null
  );
}

/** Ce que chaque mode ajoute : cellules, note unique par phrase, ou grille de phrase et catégories. */
function isModeScorable(rules: RulesProfile): boolean {
  if (rules.mode === 'kata') return isKataScorable(rules);
  if (!arePhrasesScorable(rules)) return false;
  if (rules.mode === 'classical')
    return (
      phraseGrids(rules).every(c => c.criteria.length === 1 && enterable(c.criteria[0])) &&
      rules.formulaPenalties.length === 0
    );
  return (
    phraseGrids(rules).every(c => c.criteria.every(x => markChoicesOf(x) !== null)) &&
    rules.categories.every(c => CATEGORIES.includes(c.id))
  );
}

/**
 * La saisie, la délibération et les feuilles existantes savent-elles noter ce règlement sans rien
 * perdre ? Aujourd'hui : classique à une note par phrase, sans pénalité à formule ; chorégraphie à
 * grille de phrase (niveaux ou notes en nombre fini), catégories connues, pénalités à formule
 * décidées depuis le chronométrage ; Kata à une grille par cellule, sans borne de durée. Tous : ni
 * carton à formule, ni bonus, motif libre ouvert, deux décimales.
 */
export function isScorableRules(rules: RulesProfile): boolean {
  return (
    isModeScorable(rules) &&
    !rules.cards.some(c => c.enabled && c.effect.kind === 'formula') &&
    rules.bonuses.length === 0 &&
    rules.allowOtherReason &&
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

export interface PhraseCriterionScale {
  readonly id: string;
  readonly label?: string;
  readonly max: number;
  /** Libellé de niveau : règlement personnalisé seulement. */
  readonly choices: readonly MarkChoice[];
}

/** Kata : cellules, fautes du passage 1, critères et connexion du passage 2. */
export interface KataScale {
  readonly cells: readonly {
    readonly id: string;
    readonly label?: string;
    readonly passCount: number;
    readonly points: number;
  }[];
  readonly deductions: readonly {
    readonly id: string;
    readonly label?: string;
    readonly points: number;
  }[];
  readonly maxRepeatsPerPass: number | null;
  readonly criteria: readonly PhraseCriterionScale[];
  readonly connection: {
    readonly choices: readonly MarkChoice[];
    readonly notAssessed: boolean;
  } | null;
}

/** Barème d'un règlement générique, à la forme d'un profil publié. */
export interface RulesScale extends Omit<ArtisticProfile, 'unconfirmed' | 'tieBreakers'> {
  readonly unconfirmed: readonly UnconfirmedRulesTopic[];
  /** Classique : une note par phrase, par programme. */
  readonly phraseMarks?: { readonly technique: MarkScale; readonly free: MarkScale };
  /** Chorégraphie : critères notés pour chaque phrase, avec leurs notes possibles. */
  readonly phraseCriteria?: readonly PhraseCriterionScale[];
  readonly kata?: KataScale;
  /** Chorégraphie : catégories chronométrées du règlement ; Kata : aucune. */
  readonly categories?: readonly {
    readonly id: PerformanceCategory;
    readonly label?: string;
    /** Bornes d'effectif, repères hors calcul (`category_limits`). */
    readonly minFighters?: number;
    readonly maxFighters?: number;
  }[];
  /** Chorégraphie et Kata : maximum de N1 et de N2 dans la note combinée. */
  readonly componentMax?: { readonly n1: number; readonly n2: number };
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

function classicalScaleOf(rules: RulesProfile) {
  const technique = phraseGrids(rules).find(c => c.program === 'technique')!.criteria[0];
  const free = phraseGrids(rules).find(c => c.program === 'free')!.criteria[0];
  return {
    discipline: 'classical' as const,
    scoreFormulaId: 'classical_two_programs' as const,
    phraseMax: Math.max(technique.max, free.max),
    phraseMarks: { technique: scaleOf(technique), free: scaleOf(free) },
  };
}

/** Critères et leurs notes possibles ; libellés d'un règlement personnalisé seulement. */
const choiceScalesOf = (criteria: readonly RulesCriterion[], own: boolean) =>
  criteria.map(c => ({
    id: c.id,
    max: c.max,
    ...(own ? { label: c.label } : {}),
    choices: markChoicesOf(c)!.map(({ points, label }) => ({
      points,
      ...(own && label ? { label } : {}),
    })),
  }));

function kataScaleOf(rules: RulesProfile, own: boolean) {
  const technical = passesOf(rules)!;
  const grid = artisticGrid(rules)!;
  const named = <T extends { label: string }>({ label, ...x }: T) => ({
    ...x,
    ...(own ? { label } : {}),
  });
  return {
    discipline: 'laser_kata' as const,
    scoreFormulaId: 'kata_two_runs' as const,
    difficultyCoefficients: { simple: 1, complex: 1, advanced: 1 },
    phraseMax: 0,
    kata: {
      cells: cellsOf(rules).map(named),
      deductions: technical.deductions.map(named),
      maxRepeatsPerPass: technical.maxRepeatsPerPass,
      criteria: choiceScalesOf(grid.criteria, own),
      connection: grid.connection
        ? {
            choices: grid.connection.levels.map(named),
            notAssessed: grid.connection.notAssessed,
          }
        : null,
    },
    categories: [],
    componentMax: { n1: technical.weight, n2: grid.weight },
  };
}

function choreoScaleOf(rules: RulesProfile, own: boolean) {
  const [phrases] = phraseGrids(rules);
  return {
    discipline: 'laser_choreography' as const,
    scoreFormulaId: 'weighted_sum' as const,
    phraseMax: rawMaxOf(phrases.criteria),
    phraseCriteria: choiceScalesOf(phrases.criteria, own),
    categories: rules.categories.map(c => ({
      id: c.id as PerformanceCategory,
      minFighters: c.minFighters,
      maxFighters: c.maxFighters,
      ...(own ? { label: c.label } : {}),
    })),
    componentMax: { n1: phrases.weight, n2: artisticGrid(rules)!.weight },
  };
}

function modeScaleOf(rules: RulesProfile, own: boolean) {
  if (rules.mode === 'kata') return kataScaleOf(rules, own);
  return rules.mode === 'choreo' ? choreoScaleOf(rules, own) : classicalScaleOf(rules);
}

export function rulesScaleOf(rules: RulesProfile, revision?: number): RulesScale {
  const { criteria } = artisticGrid(rules)!;
  const own = !rules.builtin;
  return {
    id: rules.id,
    version: String(revision ?? 1),
    label: rules.name,
    source: rules.source,
    allowsN3: false,
    difficultyCoefficients: byDifficulty(rules, c => c.coefficient),
    artisticCriteria: criteria.map(c => c.id),
    artisticCriterionMax: Math.max(...criteria.map(c => c.max)),
    bonusEnabled: false,
    extremesRemovalAllowed: rules.jury.extremesRemovalAllowed,
    minJudgesForExtremes: rules.jury.minJudgesForExtremes,
    unconfirmed: rules.unconfirmedRules,
    ...modeScaleOf(rules, own),
    criteria: criteria.map(c => ({
      id: c.id,
      ...scaleOf(c),
      ...(own ? { label: c.label } : {}),
    })),
    ...(own && rules.mode !== 'kata'
      ? { difficultyLabels: byDifficulty(rules, c => c.label) }
      : {}),
    ...(own && revision !== undefined ? { revision } : {}),
  };
}

export interface LabelledReason extends PenaltyReason {
  /** Libellé du règlement personnalisé ; absent : libellé traduit. */
  readonly label?: string;
}

/** Libellés propres d'un règlement personnalisé, motifs à formule compris : feuilles (ADR-0092). */
export const rulesReasonLabelsOf = (rules: RulesProfile): Readonly<Record<string, string>> =>
  Object.fromEntries(
    rules.builtin
      ? []
      : [...rules.fixedPenalties, ...rules.formulaPenalties, ...rules.cards].map(x => [
          x.id,
          x.label,
        ])
  );

/**
 * Motifs ouverts par le règlement : pénalités fixes, cartons actifs, motif libre. Points sur
 * l'échelle de la note finale (docs/adr/0090 § 4) : 10 sur 100 font 2 sur 20.
 */
export function rulesReasonsOf(rules: RulesProfile): LabelledReason[] {
  const onFinal = (points: number, appliesTo: RulesAppliesTo) =>
    points / (appliesTo === 'combined' ? (rules.combination.finalDivisor ?? 1) : 1);
  const labelOf = (label: string) => (rules.builtin ? {} : { label });
  return [
    ...rules.fixedPenalties.map(p => ({
      code: p.id,
      ...labelOf(p.label),
      color: 'yellow' as const,
      points: onFinal(p.points, p.appliesTo),
      eliminates: false,
    })),
    ...rules.cards.flatMap(c =>
      !c.enabled || c.effect.kind === 'formula'
        ? []
        : [
            {
              code: c.id,
              ...labelOf(c.label),
              color: c.color,
              points: c.effect.kind === 'points' ? onFinal(c.effect.points, c.appliesTo) : null,
              eliminates: c.effect.kind === 'elimination',
            },
          ]
    ),
    { code: OTHER_REASON, color: 'yellow' as const, points: null, eliminates: false },
  ];
}

/**
 * Phrases à journaliser : avec une grille de phrase, la note de la phrase est la somme calculée ici
 * de ses critères, jamais celle reçue ; sans grille, aucun détail par critère.
 */
export function normalizePhrases(
  rules: RulesProfile | null,
  phrases: readonly PhraseMark[]
): PhraseMark[] {
  const grid = rules?.mode === 'choreo' ? phraseGrids(rules)[0] : undefined;
  return phrases.map(({ marks, ...phrase }) => {
    if (!grid) return phrase;
    if (phrase.missing) return { ...phrase, mark: 0 };
    const own = Object.fromEntries(grid.criteria.map(c => [c.id, marks?.[c.id] ?? null]));
    return { ...phrase, mark: rawPhraseMark(grid.criteria, own), marks: own };
  });
}

export interface BallotInput {
  readonly program: StoredBallot['program'];
  readonly phrases: readonly PhraseMark[];
  readonly criteria: Readonly<Record<string, Mark>>;
  readonly cells?: readonly CellMark[];
}

/**
 * Saisie à journaliser (docs/adr/0088) : un Kata n'a que ses cellules, rangées sur celles du
 * règlement ; les autres disciplines n'en ont jamais.
 */
export function normalizeBallot(
  rules: RulesProfile | null,
  input: BallotInput,
  declared: DeclaredChoreography | null
): Omit<BallotInput, 'program'> {
  if (rules?.mode !== 'kata')
    return { phrases: normalizePhrases(rules, input.phrases), criteria: input.criteria };
  const shapes = cellsOf(rules).map(c => ({ cellId: c.id, passCount: c.passCount }));
  const cells = input.cells ?? [];
  const grid = artisticGrid(rules)!;
  const connected = grid.connection
    ? kataOrderOf(
        shapes.map(c => c.cellId),
        declared?.cells
      ).connected
    : [];
  return {
    phrases: [],
    criteria: {},
    cells:
      input.program === 'run1'
        ? normalizePasses(
            shapes,
            passesOf(rules)!.deductions.map(d => d.id),
            cells
          )
        : normalizeCellMarks(
            shapes,
            grid.criteria.map(c => c.id),
            connected,
            cells
          ),
  };
}

function toKataBallot(rules: RulesProfile, b: StoredBallot): RulesBallot {
  const cells = b.cells ?? [];
  const byCell = <T>(pick: (c: CellMark) => T | undefined) =>
    Object.fromEntries(
      cells.flatMap(c => {
        const value = pick(c);
        return value === undefined ? [] : [[c.cellId, value] as const];
      })
    );
  return {
    judgeId: b.judgeId,
    program: b.program,
    passes: byCell(c => c.passes),
    cellCriteria: { [artisticGrid(rules)!.id]: byCell(c => c.marks) },
    connections: byCell(c => c.connection),
  };
}

function toBallot(rules: RulesProfile, b: StoredBallot): RulesBallot {
  if (rules.mode === 'kata') return toKataBallot(rules, b);
  const criterion = phraseGrids(rules).find(c => c.program === b.program)?.criteria[0].id ?? '';
  return {
    judgeId: b.judgeId,
    program: b.program,
    phrases: b.phrases.map(p => ({
      phraseId: p.phraseId,
      classId: p.difficulty,
      marks: rules.mode === 'choreo' ? (p.marks ?? {}) : { [criterion]: p.mark },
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
    reason: d.reason ?? reasons.get(d.id) ?? OTHER_REASON,
    ...(d.measure === undefined ? {} : { measure: d.measure }),
    points: d.points,
    eliminated: d.eliminated,
  }));
}

function programOf(rules: RulesProfile, score: RulesProgramScore) {
  // Kata : la technique n'a de note qu'au passage 1
  const technical = (
    rules.mode === 'kata'
      ? passesOf(rules)
      : phraseGrids(rules).find(c => c.program === score.program)
  )!.id;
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
  if (rules.mode !== 'classical') return 'n1';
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
  // 0 au-delà du nombre d'occurrences permis, dans tous les modes (docs/adr/0090 § 4)
  const deducted = Object.fromEntries(
    score.deductions.map(d => [
      d.decisionId,
      d.appliesTo === 'combined' ? d.points / (rules.combination.finalDivisor ?? 1) : d.points,
    ])
  );
  if (rules.mode === 'choreo') {
    const { judges, dropped, meanTechnical } = programOf(rules, score.programs[0]);
    return {
      performanceId,
      score: {
        status: score.status,
        provisional: score.provisional,
        judges,
        dropped,
        meanTotal: score.combined,
        meanN1: meanTechnical,
        meanN2: score.components[artisticGrid(rules)!.id] ?? null,
        penalty: score.penalty,
        final: score.final,
      },
      deducted,
    };
  }
  const [technique, free] = score.programs.map(p => programOf(rules, p));
  if (rules.mode === 'kata')
    return {
      performanceId,
      score: {
        status: score.status,
        provisional: score.provisional,
        judges: [...technique.judges, ...free.judges],
        dropped: [...technique.dropped, ...free.dropped],
        meanTotal: score.combined,
        meanN1: technique.score,
        meanN2: free.score,
        penalty: score.penalty,
        final: score.final,
      },
      run1: technique,
      run2: free,
      deducted,
    };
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
    deducted,
  };
}
