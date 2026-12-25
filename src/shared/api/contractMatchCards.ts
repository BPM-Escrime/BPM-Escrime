/**
 * BPM - Escrime - Cartons des matchs individuels par le moteur (docs/adr/0104)
 * giveMatchCard, cancelMatchCard. Journal : MatchCardGiven, MatchCardCancelled.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { CardReason } from '../types';
import { command, CommandId, CompetitionId, DryRun, GROUPE_SAISIE, Id } from './contractDef';

const MatchId = Id.describe('Identifiant du match en base (composite pour le tableau)');
const CardType = z.enum(['white', 'yellow', 'red', 'black', 'p-red', 'p-black']);
const Base = {
  competitionId: CompetitionId,
  matchId: MatchId,
  dryRun: DryRun,
  expectedRevision: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Révision attendue du journal (revision_conflict sinon)'),
  commandId: CommandId,
};

export const matchCardOperations = {
  giveMatchCard: command({
    description:
      'Épreuve individuelle : carton au tireur du côté A ou B d’un match. Exactement un de « reason » (type par l’escalade sur le match) ou « type » (appareil de piste, carton P). Aucun effet sur le score. ' +
      'Noir : tireur retiré (FencerWithdrawn). Carton P : élimination directe, escrime olympique. ' +
      'Refus : invalid_input, unsupported_format, match_not_found, match_not_ready, already_withdrawn. Journal : MatchCardGiven.',
    input: z.object({
      ...Base,
      side: z.enum(['A', 'B']).describe('Côté du tireur sanctionné'),
      reason: z.enum(CardReason).optional().describe('Motif (tablette, MCP)'),
      type: CardType.optional().describe('Type imposé (appareil de piste, carton P)'),
      score: z
        .object({ scoreA: z.number().int().min(0), scoreB: z.number().int().min(0) })
        .optional()
        .describe('Carton noir en fin de match : score du moment, écrit avec l’exclusion'),
    }),
    output: z.object({
      dryRun: z.boolean(),
      matchId: z.string(),
      card: z.object({
        id: z.string(),
        fencerId: z.string(),
        type: CardType,
        reason: z.string().nullable(),
        group: z.number().int().nullable(),
        pointsAwarded: z.number(),
        excludes: z.boolean(),
        at: z.string(),
      }),
      fencerWithdrawn: z.boolean(),
      revision: z.number().int().optional(),
    }),
    permissions: [GROUPE_SAISIE],
    mcp: { name: 'give_match_card', title: 'Donner un carton dans un match' },
  }),

  cancelMatchCard: command({
    description:
      'Annule un carton d’un match individuel : Directoire technique (écran, MCP) ; tablette : le dernier du tireur seulement. Le noir ne s’annule pas ainsi (reinstateFencer). ' +
      'Refus : permission_denied (appareil ; tablette : carton plus ancien), match_not_found, card_not_found, already_withdrawn (noir). Journal : MatchCardCancelled.',
    input: z.object({ ...Base, cardId: Id.describe('Carton (getMatchCards)') }),
    output: z.object({
      dryRun: z.boolean(),
      matchId: z.string(),
      cardId: z.string(),
      revision: z.number().int().optional(),
    }),
    permissions: [GROUPE_SAISIE],
    mcp: { name: 'cancel_match_card', title: 'Annuler un carton de match', destructive: true },
  }),
};
