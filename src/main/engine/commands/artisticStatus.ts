/**
 * BPM - Escrime - Conduite artistique, côté commandes : état d'une prestation (docs/adr/0088) et, à
 * deux programmes, d'un passage (docs/adr/0127 § 6). Les transitions sont dans
 * shared/domain/artistic/passages.
 * Licensed under GPL-3.0
 */
import type { z } from 'zod';
import type { artisticOperations } from '../../../shared/api/contractArtistic';
import { canChangePassage, canChangePerformance } from '../../../shared/domain/artistic';
import { requirePassageProgram } from './artisticGuards';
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

export function changeArtisticPerformanceStatus(
  ctx: CommandContext,
  input: WriteIn<'changeArtisticPerformanceStatus'>
): Out<'changeArtisticPerformanceStatus'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const perf = requirePerformance(artisticStateOf(ctx, id), input.performanceId);
  const { performanceId, status } = input;
  if (!canChangePerformance(perf, status)) {
    throw new CommandError(
      'artistic_status_refused',
      `Changement refusé : ${perf.status} → ${status}`
    );
  }
  if (input.dryRun) return { dryRun: true };
  recordEvents(ctx, id, [{ type: EVENT.statusChanged, payload: { performanceId, status } }]);
  return { dryRun: false };
}

export function changeArtisticPassageStatus(
  ctx: CommandContext,
  input: WriteIn<'changeArtisticPassageStatus'>
): Out<'changeArtisticPassageStatus'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = artisticStateOf(ctx, id);
  const { performanceId, program, status } = input;
  const perf = requirePerformance(state, performanceId);
  requirePassageProgram(state, program);
  if (!canChangePassage(perf, program, status)) {
    const from = perf.passages.find(x => x.program === program)?.status;
    throw new CommandError(
      'artistic_status_refused',
      `Changement de passage refusé (${program}) : ${from} → ${status}`
    );
  }
  if (input.dryRun) return { dryRun: true };
  recordEvents(ctx, id, [
    { type: EVENT.passageStatusChanged, payload: { performanceId, program, status } },
  ]);
  return { dryRun: false };
}
