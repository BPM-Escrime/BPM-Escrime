/**
 * BPM - Escrime - Clôture d'un tour de poules (#1051, docs/adr/0017) : qualifiés du tour,
 * ex aequo à la barre (« ties », « tiedAtBar », docs/adr/0040).
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import {
  command,
  CommandId,
  CompetitionId,
  DryRun,
  ExpectedRevision,
  Revision,
  TiedAtBarSchema,
  PendingBarrageSchema,
  TiesAtBarInput,
} from './contractDef';

export const poolRoundOperations = {
  closePoolRound: command({
    description:
      'Clôt le tour de poules courant (toutes les poules terminées) : qualifiés selon le classement du tour (formule, puis réglage du nombre de qualifiés, ou « qualifierCount »), non-qualifiés éliminés, tour archivé ; le tour suivant se pointe puis se tire. ' +
      '« dryRun: true » donne le nombre de qualifiés et d’éliminés, et les ex aequo à la barre au-delà du quota (« tiedAtBar »), sans rien écrire. « ties » choisit le sort de ces ex aequo pour cette coupe (docs/adr/0040). Refus sous 4 qualifiés.',
    input: z.object({
      competitionId: CompetitionId,
      qualifierCount: z
        .number()
        .int()
        .min(1)
        .max(1000)
        .optional()
        .describe('Nombre de qualifiés imposé'),
      ties: TiesAtBarInput,
      dryRun: DryRun,
      expectedRevision: ExpectedRevision,
      commandId: CommandId,
    }),
    output: z.object({
      dryRun: z.boolean(),
      round: z.number().int(),
      nextRound: z.number().int(),
      qualifierCount: z.number().int().nullable(),
      qualified: z.number().int(),
      eliminated: z.number().int(),
      tiedAtBar: TiedAtBarSchema.nullable(),
      barrage: PendingBarrageSchema.nullable(),
      revision: Revision,
    }),
    permissions: ['pools:close'],
    mcp: { name: 'close_pool_round', title: 'Clore le tour de poules', destructive: true },
  }),

  generateBarrage: command({
    description:
      'Barrage des ex aequo à une barre (docs/adr/0049) : poule de barrage en 5 touches des ex aequo d’une coupe en attente, désignée par « at » (phase coupée et rang de la barre, champ « barrage » de la simulation de close_pool_round, generate_tableau ou split_competition, refus barrage_pending). Deux ex aequo : un match ; trois ou plus : tous contre tous, ordre FIE. Scores par record_score et clear_score (list_matches, kind « barrage ») ; le dernier score clôt le barrage (classement V/M, TD-TR, TD, égalité absolue tirée au sort) ; relancer ensuite la coupe. Tireur retiré pendant le barrage : « replace » relance le barrage ouvert sur les ex aequo restants (barrage_pending sans lui). Ses matchs ne comptent pas dans les poules. Refusé en épreuve par équipes.',
    input: z.object({
      competitionId: CompetitionId,
      at: z.object({
        phase: z.string().min(1).max(100).describe('Phase dont le classement est coupé'),
        bar: z.number().int().min(1).describe('Rang de la barre'),
      }),
      replace: z
        .boolean()
        .optional()
        .describe(
          'Relance : annule le barrage ouvert (non clos) de la même coupe et le recrée sur les ex aequo restants (tireur retiré par withdraw_fencer avant) ; barrage clos : refus round_closed'
        ),
      dryRun: DryRun,
      expectedRevision: ExpectedRevision,
      commandId: CommandId,
    }),
    output: z.object({
      dryRun: z.boolean(),
      barrageId: z.string(),
      phase: z.string(),
      bar: z.number().int(),
      places: z.number().int(),
      fencerIds: z.array(z.string()),
      matches: z.array(
        z.object({ matchId: z.string(), fencerAId: z.string(), fencerBId: z.string() })
      ),
      maxScore: z.number().int(),
      /** Durée d'un match (s) : celle du tour de poules coupé */
      timerSeconds: z.number().int(),
      revision: Revision,
    }),
    permissions: [['tableau:generate']],
    mcp: { name: 'generate_barrage', title: 'Lancer le barrage', destructive: true },
  }),
};
