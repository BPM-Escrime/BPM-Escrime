/**
 * BPM - Escrime - Vote des juges sur un incident, côté commandes (docs/adr/0127 § 11) : un avis, jamais
 * une pénalité ; la décision (`decideArtisticIncident`) clôt le vote. Le compte des voix est dans
 * shared/domain/artistic/incidents.
 * Licensed under GPL-3.0
 */
import type { z } from 'zod';
import type { artisticOperations } from '../../../shared/api/contractArtistic';
import {
  incidentIdOf,
  incidentsOf,
  type Incident,
  isPerformanceOpen,
  type PerformanceState,
} from '../../../shared/domain/artistic';
import { requireOwnJudge, type ArtisticViewer } from './artisticAccess';
import { juryAuthority, requireFault, requireJuror, requireOpen } from './artisticGuards';
import { artisticStateOf, requirePerformance } from './artisticJournal';
import { getCompetitionOrThrow } from './competitions';
import { CommandError, type CommandContext } from './context';
import { EVENT, recordEvents } from './eventLog';

type Ops = typeof artisticOperations;
type Out<N extends keyof Ops> = z.output<Ops[N]['output']>;
type WriteIn<N extends keyof Ops> = Omit<
  z.output<Ops[N]['input']>,
  'expectedRevision' | 'commandId'
>;

/** Votes ouverts, avec la voix de ce juge seule : jamais celle d'un pair (docs/adr/0127 § 11) */
export function openVotesOf(
  perf: PerformanceState,
  judgeId: string
): Out<'getArtisticBallot'>['votes'] {
  if (!isPerformanceOpen(perf.status)) return [];
  return incidentsOf(perf).flatMap(({ incidentId, program, phraseId, reason, vote }) => {
    if (!vote?.open) return [];
    const choice = vote.voices.find(v => v.judgeId === judgeId)?.choice ?? null;
    return [{ incidentId, program, phraseId, reason, choice }];
  });
}

export function requireIncident(perf: PerformanceState, incidentId: string) {
  const incident = incidentsOf(perf).find(i => i.incidentId === incidentId);
  if (!incident) {
    throw new CommandError('artistic_incident_not_found', `Incident introuvable : ${incidentId}`);
  }
  return incident;
}

/**
 * Juge qui n'a pas encore donné sa voix : il ne lit pas le décompte, président et Direction compris
 * (docs/adr/0127 § 11). Poste local, compte sans juge, président qui ne note pas : jamais.
 */
export const mustVoteFirst = (
  who: ArtisticViewer,
  jury: readonly string[],
  vote: Incident['vote']
): boolean =>
  who.kind !== 'station' &&
  who.judgeId !== null &&
  jury.includes(who.judgeId) &&
  vote !== null &&
  !vote.voices.some(v => v.judgeId === who.judgeId);

/** Ouvre, ou rouvre en effaçant les voix, le vote d'un incident non accepté */
export function openArtisticVote(
  ctx: CommandContext,
  input: WriteIn<'openArtisticVote'>
): Out<'openArtisticVote'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = artisticStateOf(ctx, id);
  juryAuthority(ctx, state, '');
  const perf = requirePerformance(state, input.performanceId);
  requireOpen(perf.status);
  requireFault(state, input);
  const { performanceId, program, reason } = input;
  const phraseId = input.phraseId ?? null;
  const incidentId = incidentIdOf({ program, phraseId, reason });
  if (incidentsOf(perf).some(i => i.incidentId === incidentId && i.status === 'accepted')) {
    throw new CommandError('artistic_vote_refused', 'Incident accepté : le rejeter avant le vote');
  }
  if (input.dryRun) return { dryRun: true, incidentId };
  recordEvents(ctx, id, [
    { type: EVENT.voteOpened, payload: { performanceId, program, phraseId, reason } },
  ]);
  return { dryRun: false, incidentId };
}

export function castArtisticVote(
  ctx: CommandContext,
  input: WriteIn<'castArtisticVote'>
): Out<'castArtisticVote'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = artisticStateOf(ctx, id);
  const perf = requirePerformance(state, input.performanceId);
  requireOpen(perf.status);
  requireJuror(state, input.judgeId);
  requireOwnJudge(ctx, id, state, input.judgeId);
  const { performanceId, incidentId, judgeId, choice } = input;
  if (!requireIncident(perf, incidentId).vote?.open) {
    throw new CommandError('artistic_vote_refused', 'Aucun vote ouvert sur cet incident');
  }
  if (input.dryRun) return { dryRun: true };
  recordEvents(ctx, id, [
    { type: EVENT.voteCast, payload: { performanceId, incidentId, judgeId, choice } },
  ]);
  return { dryRun: false };
}
