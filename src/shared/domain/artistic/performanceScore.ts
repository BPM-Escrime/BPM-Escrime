/**
 * BPM - Escrime - Note d'une performance : laser `2×N1+N2`, classique deux programmes (docs/adr/0087).
 * Fonctions pures ; pénalités = décisions validées ; extrêmes retirés seulement si l'épreuve le demande.
 * Licensed under GPL-3.0
 */

import type {
  ArtisticConfig,
  ArtisticProfile,
  DeclaredElement,
  JudgeScore,
  Mark,
  PenaltyDecision,
  PerformanceScore,
  PhraseMark,
} from './artistic.types';
import { assertArtisticConfig, assertProfileFormula } from './profiles';
import { criteriaMean, levelAggregatedMean, weightedPhrasesMean } from './judgeMarks';
import { isTimingDecision, TIMING_PENALTY_ROUNDING_UNCONFIRMED } from './timing';
import { extremeIndexes, mean, sumPenalties } from './scoreMath';
import { scoreElementsJudge } from './elements';

export interface JudgeBallot {
  readonly judgeId: string;
  readonly phrases: readonly PhraseMark[];
  readonly criteria?: Readonly<Record<string, Mark>>;
}

const incompleteJudge = (judgeId: string, missing: readonly string[]): JudgeScore => ({
  judgeId,
  status: 'incomplete',
  missing,
  n1: null,
  n2: null,
  total: null,
});

/** Laser : NFJ = 2 × N1 + N2, sur 30, sans N3 ni renormalisation. */
export function scoreLaserJudge(profile: ArtisticProfile, ballot: JudgeBallot): JudgeScore {
  assertProfileFormula(profile, 'laser_nfj_2n1_n2');
  const n1 = weightedPhrasesMean(profile, ballot.phrases);
  const n2 = criteriaMean(profile, ballot.criteria ?? {});
  const missing = [...n1.missing, ...n2.missing];
  if (n1.value === null || n2.value === null) return incompleteJudge(ballot.judgeId, missing);
  return {
    judgeId: ballot.judgeId,
    status: 'complete',
    missing: [],
    n1: n1.value,
    n2: n2.value,
    total: 2 * n1.value + n2.value,
  };
}

/** Classique, Programme Technique : note technique du juge. */
export function scoreClassicalTechniqueJudge(
  profile: ArtisticProfile,
  ballot: JudgeBallot
): JudgeScore {
  assertProfileFormula(profile, 'classical_two_programs');
  const t = levelAggregatedMean(profile, ballot.phrases);
  if (t.value === null) return incompleteJudge(ballot.judgeId, t.missing);
  return {
    judgeId: ballot.judgeId,
    status: 'complete',
    missing: [],
    n1: t.value,
    n2: null,
    total: t.value,
  };
}

/** Classique, Programme Libre : moyenne de la note technique et de la note artistique (six critères). */
export function scoreClassicalFreeJudge(profile: ArtisticProfile, ballot: JudgeBallot): JudgeScore {
  assertProfileFormula(profile, 'classical_two_programs');
  const t = levelAggregatedMean(profile, ballot.phrases);
  const a = criteriaMean(profile, ballot.criteria ?? {});
  const missing = [...t.missing, ...a.missing];
  if (t.value === null || a.value === null) return incompleteJudge(ballot.judgeId, missing);
  return {
    judgeId: ballot.judgeId,
    status: 'complete',
    missing: [],
    n1: t.value,
    n2: a.value,
    total: (t.value + a.value) / 2,
  };
}

interface Aggregate {
  readonly complete: boolean;
  readonly dropped: readonly string[];
  readonly meanTotal: number | null;
  readonly meanN1: number | null;
  readonly meanN2: number | null;
}

function aggregateJury(
  profile: ArtisticProfile,
  config: ArtisticConfig,
  judges: readonly JudgeScore[]
): Aggregate {
  const complete = judges.length > 0 && judges.every(j => j.status === 'complete');
  if (!complete) return { complete, dropped: [], meanTotal: null, meanN1: null, meanN2: null };
  const drop =
    config.dropExtremes === true && profile.extremesRemovalAllowed
      ? extremeIndexes(
          judges.map(j => j.total ?? 0),
          profile.minJudgesForExtremes
        )
      : [];
  const kept = judges.filter((_, i) => !drop.includes(i));
  const nums = (pick: (j: JudgeScore) => number | null) =>
    mean(kept.map(pick).filter((v): v is number => v !== null));
  return {
    complete,
    dropped: drop.map(i => judges[i].judgeId),
    meanTotal: nums(j => j.total),
    meanN1: nums(j => j.n1),
    meanN2: nums(j => j.n2),
  };
}

function isProvisional(
  profile: ArtisticProfile,
  config: ArtisticConfig,
  penalties: readonly PenaltyDecision[] = []
): boolean {
  // Pénalité issue d'une proposition de chronométrage (id « time:… ») : arrondi non confirmé
  if (TIMING_PENALTY_ROUNDING_UNCONFIRMED && penalties.some(d => isTimingDecision(d.id)))
    return true;
  if (profile.unconfirmed.includes('draft_proposal')) return true;
  if (profile.unconfirmed.includes('level_aggregation')) return true;
  if (profile.unconfirmed.includes('free_criteria_scale')) return true;
  return config.dropExtremes === true && profile.unconfirmed.includes('extremes_removal');
}

/** Laser : NFP = moyenne des NFJ − P (la bonification B reste désactivée par le profil). */
export function scoreLaserPerformance(
  profile: ArtisticProfile,
  config: ArtisticConfig,
  ballots: readonly JudgeBallot[],
  penalties: readonly PenaltyDecision[]
): PerformanceScore {
  assertProfileFormula(profile, 'laser_nfj_2n1_n2');
  assertArtisticConfig(config, profile);
  const judges = ballots.map(b => scoreLaserJudge(profile, b));
  const agg = aggregateJury(profile, config, judges);
  const pen = sumPenalties(penalties);
  const status = pen.eliminated ? 'eliminated' : agg.complete ? 'complete' : 'incomplete';
  return {
    status,
    provisional: isProvisional(profile, config, penalties),
    judges,
    dropped: agg.dropped,
    meanTotal: agg.meanTotal,
    meanN1: agg.meanN1,
    meanN2: agg.meanN2,
    penalty: pen.points,
    final: status === 'complete' && agg.meanTotal !== null ? agg.meanTotal - pen.points : null,
  };
}

/** Sabre laser artistique /20 : moyenne du jury − pénalités, jamais sous 0 (docs/adr/0124). */
export function scoreElementsPerformance(
  profile: ArtisticProfile,
  config: ArtisticConfig,
  ballots: readonly JudgeBallot[],
  penalties: readonly PenaltyDecision[],
  elements: readonly DeclaredElement[]
): PerformanceScore {
  assertProfileFormula(profile, 'laser_elements_art20');
  assertArtisticConfig(config, profile);
  const judges = ballots.map(b => scoreElementsJudge(profile, b, elements));
  const agg = aggregateJury(profile, config, judges);
  const pen = sumPenalties(penalties);
  const status = pen.eliminated ? 'eliminated' : agg.complete ? 'complete' : 'incomplete';
  return {
    status,
    provisional: isProvisional(profile, config, penalties),
    judges,
    dropped: agg.dropped,
    meanTotal: agg.meanTotal,
    meanN1: agg.meanN1,
    meanN2: agg.meanN2,
    penalty: pen.points,
    final:
      status === 'complete' && agg.meanTotal !== null
        ? Math.max(0, agg.meanTotal - pen.points)
        : null,
  };
}

export interface ClassicalProgramResult {
  readonly judges: readonly JudgeScore[];
  readonly dropped: readonly string[];
  readonly score: number | null;
  readonly meanTechnical: number | null;
}

export interface ClassicalPerformanceScore extends PerformanceScore {
  readonly technique: ClassicalProgramResult;
  readonly free: ClassicalProgramResult;
}

/** Classique : note finale = moyenne des programmes Technique et Libre − pénalités validées. */
export function scoreClassicalPerformance(
  profile: ArtisticProfile,
  config: ArtisticConfig,
  programs: { technique: readonly JudgeBallot[]; free: readonly JudgeBallot[] },
  penalties: readonly PenaltyDecision[]
): ClassicalPerformanceScore {
  assertProfileFormula(profile, 'classical_two_programs');
  assertArtisticConfig(config, profile);
  const tJudges = programs.technique.map(b => scoreClassicalTechniqueJudge(profile, b));
  const fJudges = programs.free.map(b => scoreClassicalFreeJudge(profile, b));
  const t = aggregateJury(profile, config, tJudges);
  const f = aggregateJury(profile, config, fJudges);
  const pen = sumPenalties(penalties);
  const complete = t.complete && f.complete && t.meanTotal !== null && f.meanTotal !== null;
  const status = pen.eliminated ? 'eliminated' : complete ? 'complete' : 'incomplete';
  const combined = complete ? ((t.meanTotal as number) + (f.meanTotal as number)) / 2 : null;
  return {
    status,
    provisional: isProvisional(profile, config, penalties),
    judges: [...tJudges, ...fJudges],
    dropped: [...t.dropped, ...f.dropped],
    meanTotal: combined,
    meanN1: t.meanTotal,
    meanN2: f.meanN2,
    penalty: pen.points,
    final: status === 'complete' && combined !== null ? combined - pen.points : null,
    technique: { judges: tJudges, dropped: t.dropped, score: t.meanTotal, meanTechnical: t.meanN1 },
    free: { judges: fJudges, dropped: f.dropped, score: f.meanTotal, meanTechnical: f.meanN1 },
  };
}
