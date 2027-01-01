/**
 * BPM - Escrime - Ordre de passage artistique, côté commandes (docs/adr/0127 §§ 5 et 6) : posé ou tiré
 * au sort, pour l'épreuve ou un programme, un seul événement ; la règle est dans shared/domain/artistic/runningOrder.
 * Licensed under GPL-3.0
 */
import type { z } from 'zod';
import type { artisticOperations } from '../../../shared/api/contractArtistic';
import {
  drawRunningOrder,
  inProgram,
  isValidRunningOrder,
  type ArtisticProgram,
  type PerformanceState,
} from '../../../shared/domain/artistic';
import { artisticStateOf } from './artisticJournal';
import { requirePassageProgram } from './artisticGuards';
import { getCompetitionOrThrow } from './competitions';
import { CommandError, type CommandContext } from './context';
import { EVENT, recordEvents } from './eventLog';

type Ops = typeof artisticOperations;
type Out<N extends keyof Ops> = z.output<Ops[N]['output']>;
type WriteIn<N extends keyof Ops> = Omit<
  z.output<Ops[N]['input']>,
  'expectedRevision' | 'commandId'
>;

type Ordered = Pick<PerformanceState, 'performanceId' | 'order' | 'status'>;

/**
 * Pose l'ordre de passage des prestations prévues (docs/adr/0127 § 5), ou de celles dont le passage
 * n'est pas appelé dans ce programme (§ 6) : un seul fait, posé ou tiré
 */
function recordRunningOrder(
  ctx: CommandContext,
  competitionId: string,
  orderOf: (performances: readonly Ordered[]) => string[],
  { program, dryRun }: { program?: ArtisticProgram; dryRun?: boolean }
): string[] | null {
  const id = getCompetitionOrThrow(ctx, competitionId).id;
  const state = artisticStateOf(ctx, id);
  if (program) requirePassageProgram(state, program);
  const performances = program ? inProgram(state.performances, program) : state.performances;
  const performanceIds = orderOf(performances);
  if (!isValidRunningOrder(performanceIds, performances)) {
    throw new CommandError(
      'artistic_order_invalid',
      'Ordre de passage refusé : chaque prestation prévue, une fois et elle seule'
    );
  }
  if (dryRun) return null;
  recordEvents(ctx, id, [
    { type: EVENT.runningOrderSet, payload: { performanceIds, ...(program ? { program } : {}) } },
  ]);
  return performanceIds;
}

export function setArtisticRunningOrder(
  ctx: CommandContext,
  input: WriteIn<'setArtisticRunningOrder'>
): Out<'setArtisticRunningOrder'> {
  const { competitionId, performanceIds } = input;
  return { dryRun: !recordRunningOrder(ctx, competitionId, () => performanceIds, input) };
}

/** Tirage au sort : hasard du moteur, injecté dans la règle (ADR-0002) ; le journal garde l'ordre */
export function drawArtisticRunningOrder(
  ctx: CommandContext,
  input: WriteIn<'drawArtisticRunningOrder'>,
  random: () => number = Math.random
): Out<'drawArtisticRunningOrder'> {
  const draw = (performances: readonly Ordered[]) => drawRunningOrder(performances, random);
  const performanceIds = recordRunningOrder(ctx, input.competitionId, draw, input);
  return { dryRun: !performanceIds, performanceIds };
}
