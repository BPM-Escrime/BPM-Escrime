/**
 * BPM - Escrime - Relevés de l'épreuve (#1981 lot 2)
 * Historique des scores, commentaires des formateurs, signatures du tableau, chiffres de
 * l'épreuve, XML des résultats (docs/adr/0076) : lectures, à la place des appels window.electronAPI.db de l'écran ; ajout d'un
 * commentaire de formateur (espace formateurs, #2159).
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import type { Score } from '../types';
import {
  CompetitionId,
  ExpectedRevision,
  FencerSchema,
  GROUPE_COMPETITION,
  GROUPE_SAISIE,
  Id,
  command,
  query,
} from './contractDef';
import { EventSourceSchema } from './events';

const ScorePart = z.custom<Partial<Score>>().nullable();

const ScoreAuditSchema = z.object({
  id: z.string(),
  matchId: z.string(),
  arenaId: z.string().nullable(),
  poolId: z.string().nullable(),
  matchNumber: z.number().nullable(),
  poolNumber: z.number().nullable(),
  previousScoreA: ScorePart,
  previousScoreB: ScorePart,
  newScoreA: ScorePart,
  newScoreB: ScorePart,
  changedBy: z.string(),
  changedAt: z.string(),
  reason: z.string().nullable(),
  refereeId: z.string().nullable(),
  refereeName: z.string().nullable(),
  ipAddress: z.string().nullable(),
  tableauRound: z.number().nullable().optional(),
  tableauPosition: z.number().nullable().optional(),
});

/** Signature dessinée sur la tablette : image PNG en data URL, 200 000 caractères au plus */
const SignatureImage = z
  .string()
  .max(200_000)
  .refine(s => s.startsWith('data:image/png;base64,'), 'Image PNG attendue (data URL)');

const RefereeCommentSchema = z.object({
  id: z.string(),
  competitionId: z.string(),
  refereeId: z.string(),
  author: z.string().nullable(),
  comment: z.string(),
  matchLabel: z.string().nullable(),
  createdAt: z.string(),
});

export const reportOperations = {
  listScoreAudit: query({
    description:
      'Historique des scores d’une épreuve : ancien et nouveau score, auteur, arbitre, motif de correction, adresse de la tablette (retirée sur le réseau).',
    input: z.object({ competitionId: CompetitionId }),
    output: z.array(ScoreAuditSchema),
    permissions: ['competition:read'],
    mcp: { name: 'list_score_audit', title: 'Historique des scores d’une épreuve' },
  }),

  listScoreAuthors: query({
    description:
      'Auteur de la dernière saisie du score de chaque match (docs/adr/0109) : origine et, pour un poste client, identifiant de connexion du compte. Lu du journal.',
    input: z.object({ competitionId: CompetitionId }),
    output: z.record(
      z.string(),
      z.object({ source: EventSourceSchema, name: z.string().nullable() })
    ),
    permissions: ['competition:read'],
    mcp: { name: 'list_score_authors', title: 'Auteurs des scores d’une épreuve' },
  }),

  getResultsXml: query({
    description:
      'XML des résultats de l’épreuve, individuelle ou par équipes, construit par le moteur depuis la base : profil `ffe` (BellePoule / FFE, celui de la publication GREG) ou `fie` (FIE 3.3, valide contre le schéma de la FIE), docs/adr/0076. Même fichier que export_results et publishResults. Contenu texte, jamais de chemin. Refus : unsupported_format (épreuve artistique, docs/adr/0128).',
    input: z.object({ competitionId: CompetitionId, profile: z.enum(['ffe', 'fie']) }),
    output: z.object({ content: z.string() }),
    permissions: ['competition:read'],
  }),

  listRefereeComments: query({
    description:
      'Commentaires des formateurs sur les arbitres d’une épreuve (espace formateurs), du plus ancien au plus récent.',
    input: z.object({ competitionId: CompetitionId, refereeId: Id.optional() }),
    output: z.array(RefereeCommentSchema),
    permissions: ['competition:read'],
    mcp: { name: 'list_referee_comments', title: 'Commentaires des formateurs sur les arbitres' },
  }),

  addRefereeComment: command({
    description:
      'Commentaire d’un formateur sur un arbitre de l’épreuve (espace formateurs) : texte, auteur, match en cours. Arbitre inconnu : referee_not_found.',
    input: z.object({
      competitionId: CompetitionId,
      refereeId: Id,
      comment: z.string().trim().min(1).max(4000),
      author: z.string().trim().max(100).nullable().optional(),
      matchLabel: z.string().max(200).nullable().optional(),
    }),
    output: RefereeCommentSchema,
    permissions: ['referees:write'],
    mcp: { name: 'add_referee_comment', title: 'Commenter un arbitre (formateur)' },
  }),

  signPoolSheet: command({
    description:
      'Signature d’un tireur sur la feuille de poule (tablette) : image PNG, hors journal. Tireur de la poule (fencer_not_in_pool), tous ses matchs terminés (fencer_matches_pending), feuille pas encore signée par tous (signatures_locked).',
    input: z.object({
      competitionId: CompetitionId,
      poolId: Id,
      fencerId: Id,
      signatureData: SignatureImage,
    }),
    output: z.object({
      poolId: z.string(),
      fencerId: z.string(),
      signed: z.number().int(),
      total: z.number().int(),
      locked: z.boolean(),
    }),
    permissions: [GROUPE_SAISIE],
  }),

  resetPoolSignatures: command({
    description:
      'Remise à zéro d’une feuille de poule signée par tous les tireurs (ADR-0072) : efface les signatures de la poule, pour corriger un score après signature. Les tablettes redeviennent signables ; les tireurs doivent re-signer. Hors journal : aucun événement ajouté ; expectedRevision contrôlé comme pour les autres commandes (ADR-0006). Feuille sans signature : pool_not_signed.',
    input: z.object({
      competitionId: CompetitionId,
      poolId: Id,
      expectedRevision: ExpectedRevision,
    }),
    output: z.object({ poolId: z.string(), cleared: z.number().int() }),
    permissions: [GROUPE_COMPETITION],
  }),

  signMatchSheet: command({
    description:
      'Signature d’un tireur sur la feuille d’un match du tableau (tablette) : image PNG, hors journal. Match de poule refusé (signature_tableau_only).',
    input: z.object({
      competitionId: CompetitionId,
      matchId: Id.describe('Identifiant de tableau ou composite en base'),
      fencerId: Id,
      signatureData: SignatureImage,
    }),
    output: z.object({ matchId: z.string(), fencerId: z.string() }),
    permissions: [GROUPE_SAISIE],
  }),

  getTableauSignatures: query({
    description:
      'Signatures des feuilles de match du tableau (tablette) : une image par tireur et par match.',
    input: z.object({ matchIds: z.array(Id).max(512) }),
    output: z.array(
      z.object({ matchId: z.string(), fencerId: z.string(), signatureData: z.string() })
    ),
    permissions: ['competition:read'],
  }),

  getCompetitionStats: query({
    description:
      'Chiffres de l’épreuve : tireurs, matchs de poule joués et à jouer, durée moyenne, dix meilleurs tireurs (victoires puis touches données).',
    input: z.object({ competitionId: CompetitionId }),
    output: z.object({
      totalFencers: z.number(),
      totalMatches: z.number(),
      completedMatches: z.number(),
      averageMatchDuration: z.number(),
      topFencers: z.array(
        z.object({
          fencer: FencerSchema,
          victories: z.number(),
          touchesScored: z.number(),
          touchesReceived: z.number(),
        })
      ),
    }),
    permissions: ['competition:read'],
    mcp: { name: 'get_competition_stats', title: 'Chiffres de l’épreuve' },
  }),
};
