/**
 * BPM - Escrime - Chorégraphie déclarée, côté commandes (docs/adr/0127 § 4, 0089) : à la main ou par
 * un .chore rattaché, un seul fait qui remplace en entier les valeurs déclarées.
 * Licensed under GPL-3.0
 */
import type { z } from 'zod';
import type { artisticOperations } from '../../../shared/api/contractArtistic';
import {
  canDeclareElements,
  type DeclaredChoreography,
  type PerformanceState,
} from '../../../shared/domain/artistic';
import { artisticStateOf, requirePerformance } from './artisticJournal';
import { getCompetitionOrThrow } from './competitions';
import { CommandError, type CommandContext } from './context';
import { EVENT, recordEvents } from './eventLog';

type Declare = (typeof artisticOperations)['declareArtisticChoreography'];

/** Écrit la déclaration d'une prestation pas encore commencée, ni notée, ni sortie */
export function recordDeclaration(
  ctx: CommandContext,
  competitionId: string,
  performance: PerformanceState,
  declared: DeclaredChoreography,
  fencerIds: readonly string[] | undefined,
  dryRun?: boolean
): void {
  if (!canDeclareElements(performance)) {
    throw new CommandError(
      'artistic_elements_locked',
      'Prestation commencée, sortie ou bulletin reçu'
    );
  }
  if (dryRun) return;
  recordEvents(ctx, competitionId, [
    {
      type: EVENT.choreographyDeclared,
      payload: {
        performanceId: performance.performanceId,
        declared: { ...declared },
        ...(fencerIds ? { fencerIds: [...new Set(fencerIds)] } : {}),
      },
    },
  ]);
}

export function declareArtisticChoreography(
  ctx: CommandContext,
  input: Omit<z.output<Declare['input']>, 'expectedRevision' | 'commandId'>
): z.output<Declare['output']> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const perf = requirePerformance(artisticStateOf(ctx, id), input.performanceId);
  // Identifiants de tireurs inscrits seulement : aucun texte libre au journal (ADR-0007)
  const known = new Set(ctx.db.getFencersByCompetition(id).map(f => f.id));
  const unknown = input.fencerIds?.find(f => !known.has(f));
  if (unknown !== undefined) {
    throw new CommandError('fencer_not_found', `Tireur introuvable dans l’épreuve : ${unknown}`);
  }
  recordDeclaration(ctx, id, perf, input.declared, input.fencerIds, input.dryRun);
  return { dryRun: input.dryRun === true };
}
