/**
 * BPM - Escrime - Opérations de pointage (check-in) des tireurs
 * Pointage manuel, par carte de membre du Mode Club (docs/adr/0051) et recherche de candidats.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import {
  command,
  query,
  CommandId,
  CompetitionId,
  DryRun,
  ExpectedRevision,
  FencerSchema,
  Id,
  Revision,
} from './contractDef';

const FencerKey = z.union([Id, z.number().int().min(0)]);

export const checkInOperations = {
  checkIn: command({
    description:
      'Pointe (présent) ou dépointe des tireurs d’une épreuve, par identifiant ou numéro de dossard (ref).',
    input: z.object({
      competitionId: CompetitionId,
      fencers: z.array(FencerKey).min(1).max(1000).describe('Identifiants ou numéros (ref)'),
      present: z.boolean().describe('true : présent ; false : absent'),
      dryRun: DryRun,
      expectedRevision: ExpectedRevision,
      commandId: CommandId,
    }),
    output: z.object({
      dryRun: z.boolean(),
      status: z.string(),
      matched: z.number(),
      updated: z.number(),
      skipped: z.number(),
      unknown: z.array(z.union([z.string(), z.number()])),
      revision: Revision,
    }),
    permissions: ['checkin:write'],
    mcp: { name: 'check_in', title: 'Pointer des tireurs', idempotent: true },
  }),

  // Pointage par carte de membre du Mode Club (docs/adr/0051)
  checkInByMemberCard: command({
    description:
      'Pointe présent le tireur dont la licence est celle du membre du club porteur de la carte (QR « BPC1:M:<code> » ou code seul). ' +
      'Refus : carte inconnue, membre sans licence, licence absente de l’épreuve ou portée par plusieurs tireurs, statut spécial. Repli : list_check_in_candidates puis check_in.',
    input: z.object({
      competitionId: CompetitionId,
      card: z.string().trim().min(1).max(64).describe('QR lu (BPC1:M:<code>) ou code carte'),
      dryRun: DryRun,
      expectedRevision: ExpectedRevision,
      commandId: CommandId,
    }),
    output: z.object({
      dryRun: z.boolean(),
      fencerId: z.string(),
      ref: z.number().optional(),
      lastName: z.string(),
      firstName: z.string(),
      club: z.string().optional(),
      alreadyPresent: z.boolean(),
      revision: Revision,
    }),
    permissions: ['checkin:write'],
    mcp: {
      name: 'check_in_by_member_card',
      title: 'Pointer un tireur par sa carte de membre',
      idempotent: true,
    },
  }),

  listCheckInCandidates: query({
    description:
      'Tireurs de l’épreuve dont le nom (et le prénom, s’il est donné) correspondent, sans accents ni casse. N’écrit rien : le pointage se confirme ensuite par check_in.',
    input: z.object({
      competitionId: CompetitionId,
      lastName: z.string().trim().min(1).max(100),
      firstName: z.string().trim().max(100).optional(),
    }),
    output: z.array(FencerSchema),
    permissions: ['competition:read'],
    mcp: { name: 'list_check_in_candidates', title: 'Tireurs à pointer, par nom' },
  }),
};
