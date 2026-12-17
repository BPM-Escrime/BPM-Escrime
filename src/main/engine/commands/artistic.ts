/**
 * BPM - Escrime - Escrime artistique, côté commandes (épique #2302, docs/adr/0088, 0087)
 * Chaque commande écrit un fait au journal (recordEvents, même transaction que runCommand) ;
 * l'état est rejoué par shared/domain/artistic, jamais stocké ailleurs. Pas de règle de calcul ici.
 * Licensed under GPL-3.0
 */
import { randomUUID } from 'crypto';
import type { z } from 'zod';
import type { artisticOperations } from '../../../shared/api/contractArtistic';
import {
  ARTISTIC_EVENT,
  assertArtisticConfig,
  ArtisticConfigError,
  canChangeStatus,
  judgeScoreOf,
  canMark,
  divergenceOf,
  sheetOf,
  timingRulesOf,
  planChoreImport,
  TIMING_PENALTY_ROUNDING_UNCONFIRMED,
  nextStatusOf,
  nextOrderOf,
  getArtisticProfile,
  listArtisticProfiles as listProfiles,
  programsOf,
  projectArtistic,
  standingsOf,
  type ArtisticReplayEvent,
  type ClassicalProgramResult,
  type ArtisticState,
} from '../../../shared/domain/artistic';
import { ChoreFormatError, parseChoreFile } from '../../../shared/domain/choreography';
import { getCompetitionOrThrow } from './competitions';
import { CommandError, type CommandContext } from './context';
import { EVENT, readJournal, recordEvents } from './eventLog';

type Ops = typeof artisticOperations;
type In<N extends keyof Ops> = z.output<Ops[N]['input']>;
type Out<N extends keyof Ops> = z.output<Ops[N]['output']>;
type WriteIn<N extends keyof Ops> = Omit<In<N>, 'expectedRevision' | 'commandId'>;

const ARTISTIC_TYPES = new Set<string>(Object.values(ARTISTIC_EVENT));

function stateOf(ctx: CommandContext, competitionId: string): ArtisticState {
  const events = readJournal(ctx, competitionId).filter(e => ARTISTIC_TYPES.has(e.type));
  return projectArtistic(events as unknown as ArtisticReplayEvent[]);
}

function requireProfile(state: ArtisticState) {
  const config = state.profile;
  const profile = config ? getArtisticProfile(config.profileId) : undefined;
  if (!config || !profile) {
    throw new CommandError('artistic_profile_not_set', 'Profil de notation non posé');
  }
  return { config, profile };
}

function requirePerformance(state: ArtisticState, performanceId: string) {
  const perf = state.performances.find(p => p.performanceId === performanceId);
  if (!perf) {
    throw new CommandError(
      'artistic_performance_not_found',
      `Prestation introuvable : ${performanceId}`
    );
  }
  return perf;
}

const CLOSED = new Set(['validated', 'published', 'withdrawn', 'excluded', 'cancelled']);
function requireOpen(status: string) {
  if (CLOSED.has(status)) {
    throw new CommandError('artistic_performance_closed', 'Prestation validée, publiée ou sortie');
  }
}

export function listArtisticProfiles(): Out<'listArtisticProfiles'> {
  return listProfiles().map(p => ({
    id: p.id,
    version: p.version,
    discipline: p.discipline,
    scoreFormulaId: p.scoreFormulaId,
    label: p.label,
    source: p.source,
    allowsN3: p.allowsN3,
    programs: programsOf(p.scoreFormulaId),
    artisticCriteria: [...p.artisticCriteria],
    difficultyCoefficients: { ...p.difficultyCoefficients },
    phraseMax: p.phraseMax,
    artisticCriterionMax: p.artisticCriterionMax,
    unconfirmed: [...p.unconfirmed],
  }));
}

const plainProgram = (r: ClassicalProgramResult) => ({
  judges: r.judges.map(j => ({ ...j, missing: [...j.missing] })),
  dropped: [...r.dropped],
  score: r.score,
  meanTechnical: r.meanTechnical,
});

export function getArtisticState(
  ctx: CommandContext,
  input: In<'getArtisticState'>
): Out<'getArtisticState'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const standings = standingsOf(state);
  return {
    profile: state.profile
      ? {
          profileId: state.profile.profileId,
          n3Enabled: state.profile.n3Enabled,
          dropExtremes: state.profile.dropExtremes,
        }
      : null,
    jury: state.jury
      ? { judgeIds: [...state.jury.judgeIds], presidentId: state.jury.presidentId }
      : null,
    performances: state.performances.map(p => {
      const s = standings.performances.find(x => x.performanceId === p.performanceId);
      return {
        performanceId: p.performanceId,
        title: p.title,
        order: p.order,
        fencerIds: [...p.fencerIds],
        status: p.status,
        category: p.category,
        declared: p.declared ? { ...p.declared } : null,
        nextStatus: nextStatusOf(p.status),
        ballots: p.ballots.map(b => ({
          program: b.program,
          judgeId: b.judgeId,
          ballotVersion: b.ballotVersion,
          closed: b.closed,
        })),
        penalties: p.penalties.map(d => ({ ...d })),
        score: s
          ? {
              ...s.score,
              judges: s.score.judges.map(j => ({ ...j, missing: [...j.missing] })),
              dropped: [...s.score.dropped],
            }
          : null,
        technique: s?.technique && plainProgram(s.technique),
        free: s?.free && plainProgram(s.free),
      };
    }),
    ranking: standings.ranking.map(r => ({ ...r })),
  };
}

export function getArtisticBallot(
  ctx: CommandContext,
  input: In<'getArtisticBallot'>
): Out<'getArtisticBallot'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const perf = requirePerformance(stateOf(ctx, id), input.performanceId);
  const b = perf.ballots.find(x => x.program === input.program && x.judgeId === input.judgeId);
  return {
    ballotVersion: b?.ballotVersion ?? 0,
    closed: b?.closed ?? false,
    phrases: (b?.phrases ?? []).map(p => ({ ...p })),
    criteria: { ...(b?.criteria ?? {}) },
  };
}

export function setArtisticProfile(
  ctx: CommandContext,
  input: WriteIn<'setArtisticProfile'>
): Out<'setArtisticProfile'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const profile = getArtisticProfile(input.profileId);
  if (!profile) {
    throw new CommandError('artistic_profile_unknown', `Profil inconnu : ${input.profileId}`);
  }
  const config = {
    profileId: input.profileId,
    n3Enabled: input.n3Enabled,
    dropExtremes: input.dropExtremes,
  };
  try {
    assertArtisticConfig(config, profile);
    if (config.dropExtremes && !profile.extremesRemovalAllowed) {
      throw new ArtisticConfigError('n3_not_allowed');
    }
  } catch (e) {
    if (e instanceof ArtisticConfigError) {
      throw new CommandError('artistic_config_refused', `Configuration refusée : ${e.issue}`);
    }
    throw e;
  }
  const state = stateOf(ctx, id);
  if (state.performances.length > 0) {
    throw new CommandError('artistic_profile_locked', 'Profil figé : une prestation est inscrite');
  }
  if (input.dryRun) return { dryRun: true };
  recordEvents(ctx, id, [{ type: EVENT.profileSet, payload: config }]);
  return { dryRun: false };
}

export function registerArtisticPerformance(
  ctx: CommandContext,
  input: WriteIn<'registerArtisticPerformance'>
): Out<'registerArtisticPerformance'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  requireProfile(state);
  if (input.dryRun) return { dryRun: true, performanceId: null };
  const performanceId = `perf_${randomUUID()}`;
  recordEvents(ctx, id, [
    {
      type: EVENT.performanceRegistered,
      payload: {
        performanceId,
        title: input.title,
        order: input.order ?? nextOrderOf(state.performances.map(p => p.order)),
        fencerIds: input.fencerIds,
        ...(input.category ? { category: input.category } : {}),
      },
    },
  ]);
  return { dryRun: false, performanceId };
}

/** Texte UTF-8 d'un contenu base64 (BOM conservé : le lecteur le retire) */
function decodeChoreContent(content: string): string {
  return Buffer.from(content, 'base64').toString('utf8');
}

export function importArtisticChoreography(
  ctx: CommandContext,
  input: WriteIn<'importArtisticChoreography'>
): Out<'importArtisticChoreography'> {
  const comp = getCompetitionOrThrow(ctx, input.competitionId);
  const state = stateOf(ctx, comp.id);
  requireProfile(state);
  let project;
  try {
    project = parseChoreFile(decodeChoreContent(input.content));
  } catch (e) {
    if (e instanceof ChoreFormatError) {
      throw new CommandError('invalid_file', `Fichier .chore illisible (${e.reason})`);
    }
    throw e;
  }
  const plan = planChoreImport(
    project,
    ctx.db.getFencersByCompetition(comp.id).map(f => ({ id: f.id, license: f.license })),
    input.title
  );
  const summary = {
    title: plan.title,
    category: plan.category,
    declared: { ...plan.declared },
    matchedFighters: plan.fencerIds.length,
    unmatchedFighters: plan.unmatched,
    warnings: [...plan.warnings],
  };
  if (input.dryRun) return { dryRun: true, performanceId: null, ...summary };
  const performanceId = `perf_${randomUUID()}`;
  recordEvents(ctx, comp.id, [
    {
      type: EVENT.performanceRegistered,
      payload: {
        performanceId,
        title: plan.title,
        order: nextOrderOf(state.performances.map(p => p.order)),
        fencerIds: [...plan.fencerIds],
        ...(plan.category ? { category: plan.category } : {}),
        declared: { ...plan.declared },
      },
    },
  ]);
  return { dryRun: false, performanceId, ...summary };
}

export function composeArtisticJury(
  ctx: CommandContext,
  input: WriteIn<'composeArtisticJury'>
): Out<'composeArtisticJury'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  if (input.dryRun) return { dryRun: true };
  const judgeIds = [...new Set(input.judgeIds)];
  recordEvents(ctx, id, [
    {
      type: EVENT.juryComposed,
      payload: { judgeIds, presidentId: input.presidentId ?? null },
    },
  ]);
  return { dryRun: false };
}

export function submitArtisticBallot(
  ctx: CommandContext,
  input: WriteIn<'submitArtisticBallot'>
): Out<'submitArtisticBallot'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const { profile } = requireProfile(state);
  const perf = requirePerformance(state, input.performanceId);
  requireOpen(perf.status);
  if (!programsOf(profile.scoreFormulaId).includes(input.program)) {
    throw new CommandError('artistic_program_invalid', `Programme non prévu : ${input.program}`);
  }
  if (!state.jury || !state.jury.judgeIds.includes(input.judgeId)) {
    throw new CommandError(
      'artistic_judge_not_in_jury',
      state.jury ? `Juge absent du jury : ${input.judgeId}` : 'Jury non composé'
    );
  }
  const previous = perf.ballots.find(
    b => b.program === input.program && b.judgeId === input.judgeId
  );
  const ballotVersion = (previous?.ballotVersion ?? 0) + 1;
  if (input.dryRun) return { dryRun: true, ballotVersion };
  recordEvents(ctx, id, [
    {
      type: EVENT.ballotSubmitted,
      payload: {
        performanceId: input.performanceId,
        program: input.program,
        judgeId: input.judgeId,
        phrases: input.phrases,
        criteria: input.criteria,
        ballotVersion,
      },
    },
  ]);
  return { dryRun: false, ballotVersion };
}

function requireTiming(state: ArtisticState, performanceId: string) {
  const { profile } = requireProfile(state);
  const perf = requirePerformance(state, performanceId);
  const rules = timingRulesOf(profile.id);
  if (!rules || !perf.category) {
    throw new CommandError(
      'artistic_timing_unavailable',
      !rules ? 'Le profil n’a pas de chronométrage' : 'Prestation sans catégorie'
    );
  }
  return { perf, timing: rules, category: perf.category, profile };
}

export function markArtisticTime(
  ctx: CommandContext,
  input: WriteIn<'markArtisticTime'>
): Out<'markArtisticTime'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const { perf } = requireTiming(state, input.performanceId);
  requireOpen(perf.status);
  const mine = perf.timeMarks.filter(m => m.timekeeperId === input.timekeeperId);
  if (!canMark(mine, input.kind)) {
    throw new CommandError(
      'artistic_time_mark_invalid',
      `Relevé « ${input.kind} » hors séquence pour ${input.timekeeperId}`
    );
  }
  if (input.dryRun) return { dryRun: true, at: null };
  // Horloge du moteur : seule autorité de temps (un chronométreur n'envoie pas d'heure).
  const at = Date.now();
  recordEvents(ctx, id, [
    {
      type: EVENT.timeMarked,
      payload: {
        performanceId: input.performanceId,
        timekeeperId: input.timekeeperId,
        kind: input.kind,
        at,
        ...(input.kind === 'opposition_start' && input.fighters
          ? { fighters: input.fighters }
          : {}),
      },
    },
  ]);
  return { dryRun: false, at };
}

export function getArtisticTiming(
  ctx: CommandContext,
  input: In<'getArtisticTiming'>
): Out<'getArtisticTiming'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const { profile } = requireProfile(state);
  const perf = requirePerformance(state, input.performanceId);
  const now = Date.now();
  const timing = timingRulesOf(profile.id);
  const category = perf.category;
  if (!timing || !category) {
    return {
      serverNow: now,
      category,
      limits: null,
      timekeepers: [],
      divergence: null,
      provisional: false,
    };
  }
  const ids = [...new Set(perf.timeMarks.map(m => m.timekeeperId))];
  const sheets = ids.map(t =>
    sheetOf(
      t,
      perf.timeMarks.filter(m => m.timekeeperId === t),
      timing,
      category,
      now
    )
  );
  return {
    serverNow: now,
    category,
    limits: { ...timing.categories[category] },
    timekeepers: sheets.map(s => ({
      ...s,
      violations: s.violations.map(v => ({ ...v })),
      proposals: s.proposals.map(p => ({ ...p })),
    })),
    divergence: divergenceOf(sheets),
    provisional: TIMING_PENALTY_ROUNDING_UNCONFIRMED,
  };
}

export function closeArtisticBallot(
  ctx: CommandContext,
  input: WriteIn<'closeArtisticBallot'>
): Out<'closeArtisticBallot'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  requireProfile(state);
  const perf = requirePerformance(state, input.performanceId);
  requireOpen(perf.status);
  const ballot = perf.ballots.find(b => b.program === input.program && b.judgeId === input.judgeId);
  if (!ballot) {
    throw new CommandError(
      'artistic_ballot_not_found',
      `Aucun bulletin de ${input.judgeId} (${input.program})`
    );
  }
  const standing = standingsOf(state).performances.find(
    x => x.performanceId === input.performanceId
  );
  const mine = judgeScoreOf(standing, input.program, input.judgeId);
  if (mine?.status !== 'complete') {
    throw new CommandError(
      'artistic_ballot_incomplete',
      `Bulletin incomplet : ${(mine?.missing ?? []).join(', ') || 'rien de noté'}`
    );
  }
  if (input.dryRun || ballot.closed) {
    return { dryRun: input.dryRun === true, ballotVersion: ballot.ballotVersion };
  }
  recordEvents(ctx, id, [
    {
      type: EVENT.ballotClosed,
      payload: {
        performanceId: input.performanceId,
        program: input.program,
        judgeId: input.judgeId,
        ballotVersion: ballot.ballotVersion,
      },
    },
  ]);
  return { dryRun: false, ballotVersion: ballot.ballotVersion };
}

export function decideArtisticPenalty(
  ctx: CommandContext,
  input: WriteIn<'decideArtisticPenalty'>
): Out<'decideArtisticPenalty'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  requireProfile(state);
  requireOpen(requirePerformance(state, input.performanceId).status);
  if (input.dryRun) return { dryRun: true, decisionId: input.decisionId ?? null };
  const decisionId = input.decisionId ?? `pen_${randomUUID()}`;
  recordEvents(ctx, id, [
    {
      type: EVENT.penaltyDecided,
      payload: {
        performanceId: input.performanceId,
        decisionId,
        points: input.points,
        eliminated: input.eliminated === true,
      },
    },
  ]);
  return { dryRun: false, decisionId };
}

export function changeArtisticPerformanceStatus(
  ctx: CommandContext,
  input: WriteIn<'changeArtisticPerformanceStatus'>
): Out<'changeArtisticPerformanceStatus'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const perf = requirePerformance(state, input.performanceId);
  if (!canChangeStatus(perf.status, input.status)) {
    throw new CommandError(
      'artistic_status_refused',
      `Changement refusé : ${perf.status} → ${input.status}`
    );
  }
  if (input.dryRun) return { dryRun: true };
  recordEvents(ctx, id, [
    {
      type: EVENT.statusChanged,
      payload: { performanceId: input.performanceId, status: input.status },
    },
  ]);
  return { dryRun: false };
}

const strip =
  <I extends { expectedRevision?: unknown; commandId?: unknown }, O>(
    f: (ctx: CommandContext, input: Omit<I, 'expectedRevision' | 'commandId'>) => O
  ) =>
  (ctx: CommandContext, { expectedRevision: _r, commandId: _c, ...input }: I): O =>
    f(ctx, input as Omit<I, 'expectedRevision' | 'commandId'>);

export const artisticHandlers = {
  listArtisticProfiles: () => listArtisticProfiles(),
  getArtisticState,
  getArtisticBallot,
  setArtisticProfile: strip<In<'setArtisticProfile'>, Out<'setArtisticProfile'>>(
    setArtisticProfile
  ),
  registerArtisticPerformance: strip<
    In<'registerArtisticPerformance'>,
    Out<'registerArtisticPerformance'>
  >(registerArtisticPerformance),
  importArtisticChoreography: strip<
    In<'importArtisticChoreography'>,
    Out<'importArtisticChoreography'>
  >(importArtisticChoreography),
  composeArtisticJury: strip<In<'composeArtisticJury'>, Out<'composeArtisticJury'>>(
    composeArtisticJury
  ),
  submitArtisticBallot: strip<In<'submitArtisticBallot'>, Out<'submitArtisticBallot'>>(
    submitArtisticBallot
  ),
  markArtisticTime: strip<In<'markArtisticTime'>, Out<'markArtisticTime'>>(markArtisticTime),
  getArtisticTiming,
  closeArtisticBallot: strip<In<'closeArtisticBallot'>, Out<'closeArtisticBallot'>>(
    closeArtisticBallot
  ),
  decideArtisticPenalty: strip<In<'decideArtisticPenalty'>, Out<'decideArtisticPenalty'>>(
    decideArtisticPenalty
  ),
  changeArtisticPerformanceStatus: strip<
    In<'changeArtisticPerformanceStatus'>,
    Out<'changeArtisticPerformanceStatus'>
  >(changeArtisticPerformanceStatus),
};
