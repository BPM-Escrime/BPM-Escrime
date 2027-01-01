/**
 * BPM - Escrime - Ordre de passage artistique, côté commandes (docs/adr/0127 § 5) : posé ou tiré au
 * sort, un seul événement ; la règle est dans shared/domain/artistic/runningOrder.
 * Licensed under GPL-3.0
 */
import type { z } from 'zod';
import type { artisticOperations } from '../../../shared/api/contractArtistic';
import {
  drawRunningOrder,
  isValidRunningOrder,
  type ArtisticState,
} from '../../../shared/domain/artistic';
import { artisticStateOf } from './artisticJournal';
import { getCompetitionOrThrow } from './competitions';
import { CommandError, type CommandContext } from './context';
import { EVENT, recordEvents } from './eventLog';

type Ops = typeof artisticOperations;
type Out<N extends keyof Ops> = z.output<Ops[N]['output']>;
type WriteIn<N extends keyof Ops> = Omit<
  z.output<Ops[N]['input']>,
  'expectedRevision' | 'commandId'
>;

/** Pose l'ordre de passage des prestations prévues (docs/adr/0127 § 5) : un seul fait, posé ou tiré */
function recordRunningOrder(
  ctx: CommandContext,
  competitionId: string,
  orderOf: (state: ArtisticState) => string[],
  dryRun?: boolean
): string[] | null {
  const id = getCompetitionOrThrow(ctx, competitionId).id;
  const state = artisticStateOf(ctx, id);
  const performanceIds = orderOf(state);
  if (!isValidRunningOrder(performanceIds, state.performances)) {
    throw new CommandError(
      'artistic_order_invalid',
      'Ordre de passage refusé : chaque prestation prévue, une fois et elle seule'
    );
  }
  if (dryRun) return null;
  recordEvents(ctx, id, [{ type: EVENT.runningOrderSet, payload: { performanceIds } }]);
  return performanceIds;
}

export function setArtisticRunningOrder(
  ctx: CommandContext,
  input: WriteIn<'setArtisticRunningOrder'>
): Out<'setArtisticRunningOrder'> {
  const { competitionId, performanceIds, dryRun } = input;
  return { dryRun: !recordRunningOrder(ctx, competitionId, () => performanceIds, dryRun) };
}

/** Tirage au sort : hasard du moteur, injecté dans la règle (ADR-0002) ; le journal garde l'ordre */
export function drawArtisticRunningOrder(
  ctx: CommandContext,
  input: WriteIn<'drawArtisticRunningOrder'>,
  random: () => number = Math.random
): Out<'drawArtisticRunningOrder'> {
  const draw = (state: ArtisticState) => drawRunningOrder(state.performances, random);
  const performanceIds = recordRunningOrder(ctx, input.competitionId, draw, input.dryRun);
  return { dryRun: !performanceIds, performanceIds };
}
