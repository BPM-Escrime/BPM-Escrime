/**
 * BPM - Escrime - Opérations des arbitres d'une épreuve (docs/adr/0014, 0084) : réglages
 * d'affectation (neutralité, rotation, rôles posés), affectation automatique par le moteur unique
 * (poules ou tour de tableau, principal puis assistant et vidéo), affectation à la main.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import {
  CommandId,
  CompetitionId,
  DryRun,
  ExpectedRevision,
  Id,
  Revision,
  command,
} from './contractDef';
import {
  NeutralityCriterion,
  PoolCompositionItem,
  RefereeRoleSchema,
  StripNumber,
} from './poolCompositionSchema';

const Neutrality = z.object({
  club: z.boolean().optional().describe('Pas d’arbitre du club d’un tireur'),
  nationality: z.boolean().optional().describe('Pas d’arbitre de la nation d’un tireur'),
  region: z.boolean().optional().describe('Pas d’arbitre de la ligue d’un tireur'),
});
/** Tour de tableau par sa taille (64, 32… ; 8 = quarts) ; null : jamais (docs/adr/0084 §4) */
const FromRound = z
  .number()
  .int()
  .min(2)
  .nullable()
  .describe('À partir du tour de cette taille (64, 32… ; 8 = quarts) ; null : jamais');
const RefereeRolesPatch = z.object({
  assistant: z
    .object({
      pools: z
        .boolean()
        .optional()
        .describe('Assistant en poules (poule dédoublée : un par piste)'),
      fromRound: FromRound.optional(),
    })
    .optional()
    .describe('Assistant (deuxième arbitre, A)'),
  video: z
    .object({ fromRound: FromRound.optional() })
    .optional()
    .describe('Arbitre vidéo (V), tableau seulement'),
});
const ResolvedRefereeing = z.object({
  neutrality: z.object({ club: z.boolean(), nationality: z.boolean(), region: z.boolean() }),
  balance: z.boolean(),
  maxConsecutiveMatches: z.number(),
  minRestTimeMinutes: z.number(),
  roles: z.object({
    assistant: z.object({
      pools: z.boolean(),
      fromRound: z
        .union([z.number().int(), z.literal('all')])
        .nullable()
        .describe(
          '« all » : tout le tableau (compatibilité de maxRefereesPerMatch, jamais écrite)'
        ),
    }),
    video: z.object({ fromRound: z.number().int().nullable() }),
  }),
});

const RefereeSlotRef = z.object({
  kind: z.enum(['pool', 'tableau']),
  number: z.number().int(),
  round: z.number().int().optional(),
  matchId: z.string().optional(),
});

export const refereeingOperations = {
  setRefereeingSettings: command({
    description:
      'Réglages d’affectation des arbitres de l’épreuve (neutralité club / nation / ligue, équilibrage de la charge, rotation, rôles posés par l’affectation automatique). Seuls les champs fournis changent ; les autres réglages de l’épreuve sont conservés. « roles » (docs/adr/0084 §4) : assistant en poules et dans le tableau à partir d’un tour, arbitre vidéo à partir d’un tour ; absent : ni assistant ni vidéo ; « assistant.fromRound » absent : maxRefereesPerMatch relu en compatibilité (2 ou plus : assistant dans tout le tableau, rendu « all »). maxRefereesPerPool n’est plus lu. L’affectation automatique pose au plus un assistant par poule (par piste d’une poule dédoublée) ; au-delà, à la main.',
    input: z.object({
      competitionId: CompetitionId,
      neutrality: Neutrality.optional(),
      balance: z.boolean().optional().describe('Équilibrer la charge entre arbitres'),
      maxConsecutiveMatches: z.number().int().min(1).max(20).optional(),
      minRestTimeMinutes: z.number().int().min(0).max(240).optional(),
      roles: RefereeRolesPatch.optional().describe(
        'Rôles posés par assign_referees en plus du principal (docs/adr/0084 §4)'
      ),
      trainees: z
        .array(Id)
        .max(200)
        .optional()
        .describe(
          'Arbitres en formation (liste complète, [] : personne) : exercice de feuille de poule sur la tablette (docs/adr/0115)'
        ),
      dryRun: DryRun,
      expectedRevision: ExpectedRevision,
      commandId: CommandId,
    }),
    output: z.object({ dryRun: z.boolean(), refereeing: ResolvedRefereeing, revision: Revision }),
    permissions: ['referees:write'],
    mcp: {
      name: 'set_refereeing_settings',
      title: 'Réglages d’affectation des arbitres',
      idempotent: true,
    },
  }),

  assignReferees: command({
    description:
      'Un arbitre principal par poule sans arbitre, parmi les arbitres pointés, par le même moteur que l’écran (affectation optimale, neutralité selon les réglages de l’épreuve ; un arbitre peut enchaîner plusieurs poules). Une poule sans arbitre neutre reste sans arbitre : « unassigned » donne les arbitres écartés et leurs raisons, « warnings » le résumé. « replace: true » réaffecte les poules ayant un match à jouer. « lockedMatchIds » : matchs qui gardent leurs arbitres. Arbitres occupés sur une autre épreuve de la journée écartés. « composition » : poules provisoires de la préparation (aperçu, dryRun: true obligatoire ; poules à « refereeIds » gardées sauf replace), docs/adr/0053. ' +
      'Rôles (docs/adr/0084) : après les principaux, un assistant par poule si le réglage « roles » le demande (poule dédoublée : un par piste), pris parmi les arbitres restants. « scope: tableauRound » et « round » (taille du tour : 64, 32… ; 8 = quarts) : un principal par match à arbitrer du tour (tableau unique ou tableaux des groupes, consolations et consolante), puis assistant et vidéo selon le réglage ; « matchAssignments » et « unassignedMatches » en rendent compte. Un arbitre n’est jamais posé sur deux rencontres simultanées.',
    input: z
      .object({
        competitionId: CompetitionId,
        scope: z
          .enum(['pools', 'tableauRound'])
          .optional()
          .describe('Poules (défaut) ou un tour de tableau (« round »)'),
        round: z
          .number()
          .int()
          .min(2)
          .optional()
          .describe(
            'scope tableauRound : taille du tour (64, 32… ; 8 = quarts, 3 = petite finale, 2 = finale)'
          ),
        replace: z
          .boolean()
          .optional()
          .describe('Réaffecter les poules ayant un match à jouer, ou les matchs du tour'),
        includeUnchecked: z.boolean().optional().describe('Accepter les arbitres non pointés'),
        lockedMatchIds: z
          .array(Id)
          .max(2000)
          .optional()
          .describe(
            'Matchs verrouillés : ils gardent leurs arbitres (docs/adr/0084 §5). Poule : leur principal devient celui de la poule'
          ),
        composition: z
          .array(PoolCompositionItem)
          .min(1)
          .max(200)
          .optional()
          .describe(
            'Poules provisoires de la préparation, à la place des poules lancées : aperçu seulement (dryRun: true), docs/adr/0053'
          ),
        dryRun: DryRun,
        expectedRevision: ExpectedRevision,
        commandId: CommandId,
      })
      .refine(i => (i.scope === 'tableauRound') === (i.round !== undefined), {
        message: 'round avec scope tableauRound, et seulement avec lui',
      })
      .refine(i => i.scope !== 'tableauRound' || i.composition === undefined, {
        message: 'composition réservée aux poules',
      })
      .refine(i => i.composition === undefined || i.lockedMatchIds === undefined, {
        message: 'lockedMatchIds : poules lancées seulement (pas avec composition)',
      }),
    output: z.object({
      dryRun: z.boolean(),
      assignments: z.array(
        z.object({
          poolNumber: z.number(),
          referee: z.string(),
          refereeId: z.string(),
          role: RefereeRoleSchema,
          strip: z
            .number()
            .int()
            .describe('Rang de la piste (poule dédoublée : 0 à N − 1 ; sinon 0)'),
        })
      ),
      matchAssignments: z.array(
        z.object({
          matchId: z.string(),
          round: z.number(),
          referee: z.string(),
          refereeId: z.string(),
          role: RefereeRoleSchema,
        })
      ),
      unassignedMatches: z.array(
        z.object({
          matchId: z.string(),
          role: RefereeRoleSchema,
          conflicts: z.array(
            z.object({
              referee: z.string(),
              refereeId: z.string(),
              reasons: z.array(NeutralityCriterion),
            })
          ),
        })
      ),
      unassigned: z.array(
        z.object({
          poolNumber: z.number(),
          conflicts: z.array(
            z.object({
              referee: z.string(),
              refereeId: z.string(),
              reasons: z.array(NeutralityCriterion),
            })
          ),
        })
      ),
      shortages: z
        .array(
          z.object({
            slots: z.array(RefereeSlotRef),
            missing: z.number().int(),
            compatible: z.array(Id),
            conflicts: z.array(
              z.object({
                refereeId: Id,
                slot: RefereeSlotRef,
                reasons: z.array(NeutralityCriterion),
              })
            ),
          })
        )
        .describe('Groupes de créneaux en manque de principaux (identifiants d’arbitres)'),
      warnings: z.array(z.string()),
      revision: Revision,
    }),
    permissions: ['referees:assign'],
    mcp: {
      name: 'assign_referees',
      title: 'Arbitres des poules ou d’un tour de tableau',
      idempotent: true,
    },
  }),

  assignReferee: command({
    description:
      'Arbitre choisi à la main (docs/adr/0014), pour une poule (« poolNumber » : il remplace l’arbitre principal et passe sur les matchs de la poule) ou pour un match (« matchId » : poule, tableau ou consolante, ce match seulement). Un arbitre non neutre est accepté et signalé (« conflicts »). « refereeId: null » retire l’arbitre. ' +
      '« role » (docs/adr/0084) : P par défaut (remplace le principal) ; A ou V ajoute l’arbitre dans ce rôle ou l’y déplace (A avec null : retire les assistants, de la piste en poule dédoublée ; V avec null : l’arbitre vidéo). Poule : jamais V ; poule dédoublée : « strip » désigne la piste, qui a son P et ses A (un arbitre sur une seule piste). Match de poule sans arbitre propre : il reprend ceux de sa poule (null l’y ramène). Rôle déjà pris (second V, arbitre déjà sur une autre piste) : referee_already_assigned.',
    input: z
      .object({
        competitionId: CompetitionId,
        poolNumber: z.number().int().min(1).optional().describe('Numéro de la poule'),
        strip: StripNumber.optional().describe('Poule dédoublée : piste de l’arbitre (ADR-0074)'),
        matchId: Id.optional().describe('Match de poule ou de tableau (list_matches)'),
        refereeId: Id.nullable().describe('Identifiant de l’arbitre (list_referees), ou null'),
        role: RefereeRoleSchema.optional().describe(
          'Rôle de l’arbitre : P principal (défaut), A assistant, V vidéo (docs/adr/0084)'
        ),
        dryRun: DryRun,
        expectedRevision: ExpectedRevision,
        commandId: CommandId,
      })
      .refine(i => (i.poolNumber === undefined) !== (i.matchId === undefined), {
        message: 'poolNumber ou matchId, l’un des deux exactement',
      }),
    output: z.object({
      dryRun: z.boolean(),
      poolNumber: z.number().nullable(),
      matchId: z.string().nullable(),
      referee: z.string().nullable(),
      role: RefereeRoleSchema,
      conflicts: z.array(NeutralityCriterion),
      warnings: z.array(z.string()),
      revision: Revision,
    }),
    permissions: ['referees:assign'],
    mcp: { name: 'assign_referee', title: 'Arbitre à la main (poule ou match)', idempotent: true },
  }),
};
