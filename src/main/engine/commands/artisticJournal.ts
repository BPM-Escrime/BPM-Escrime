/**
 * BPM - Escrime - État artistique rejoué depuis le journal de l'épreuve (docs/adr/0088).
 * Licensed under GPL-3.0
 */
import {
  ARTISTIC_EVENT,
  projectArtistic,
  type ArtisticReplayEvent,
  type ArtisticState,
} from '../../../shared/domain/artistic';
import { CommandError, type CommandContext } from './context';
import { readJournal } from './eventLog';

const ARTISTIC_TYPES = new Set<string>(Object.values(ARTISTIC_EVENT));

export function artisticStateOf(ctx: CommandContext, competitionId: string): ArtisticState {
  const events = readJournal(ctx, competitionId).filter(e => ARTISTIC_TYPES.has(e.type));
  return projectArtistic(events as unknown as ArtisticReplayEvent[]);
}

export function requirePerformance(state: ArtisticState, performanceId: string) {
  const perf = state.performances.find(p => p.performanceId === performanceId);
  if (!perf) {
    throw new CommandError(
      'artistic_performance_not_found',
      `Prestation introuvable : ${performanceId}`
    );
  }
  return perf;
}
