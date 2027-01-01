/**
 * BPM - Escrime - Événements du journal d'une épreuve (#1980, docs/adr/0007)
 * Un événement est un fait accompli, nommé au passé ; sa charge porte des identifiants,
 * jamais de nom (RGPD). Types et charges sont déclarés ICI, une fois, en union zod :
 * le moteur écrit ces types, le contrat les expose, les clients les lisent.
 * Évolution d'une charge : incrémenter schemaVersion et ajouter un membre, sauf un champ
 * facultatif rétrocompatible (`.optional()` en schemaVersion 1, sens de son absence fixé par
 * l'ADR qui l'introduit, docs/adr/0007) ; un événement stocké ne se réécrit jamais.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import {
  ARTISTIC_EVENT,
  ARTISTIC_PROGRAMS,
  PASSAGE_STATUSES,
  PERFORMANCE_STATUSES,
} from '../domain/artistic/artisticState';
import { VOTE_CHOICES } from '../domain/artistic/incidents';
import { DeclaredChoreographySchema } from './declaredChoreographySchema';
import { KataCellSchema } from './kataCellSchema';
import { RulesProfileSchema } from './rulesProfileSchema';

const Id = z.string();
/** Groupe d'un tableau séparé après les poules (aujourd'hui le sexe : « F », « M ») */
const Group = z.string();
const SpecialStatus = z.enum(['abandon', 'forfait', 'exclusion']);
/** Carton E (arène Sabre Laser), table team_match_cards */
const TeamCardType = z.enum(['white', 'yellow', 'red', 'black']);
/** Carton individuel (CardType) */
const RelayCardType = z.enum(['WHITE', 'YELLOW', 'RED', 'BLACK']);
/**
 * Réglages de la préparation qui ont produit les poules lancées (docs/adr/0066) : nombre de
 * poules, tailles, critères de séparation dans l'ordre de priorité du DT. Absent de
 * `PoolsGenerated` : réglages inconnus (poules lancées avant l'ADR-0066)
 */
export const PoolPreparationPayload = z.object({
  poolCount: z.number().int().min(1).max(200),
  minPerPool: z.number().int().min(2).max(64),
  maxPerPool: z.number().int().min(2).max(64),
  separation: z
    .array(
      z.object({
        key: z.enum(['byRanking', 'byClub', 'byRegion', 'byNation', 'byLevel']),
        enabled: z.boolean(),
      })
    )
    .max(5),
});
export type PoolPreparation = z.infer<typeof PoolPreparationPayload>;

/**
 * Tirage d'un tableau (docs/adr/0045) : mode, graine, identifiants dans l'ordre d'entrée tiré.
 * Tirage manuel saisi par le DT : `manual: true`, sans graine (amendée le 2026-11-29).
 * Absent : tableau tiré avant (placement strict, ordre du placement)
 */
export const TableauDrawPayload = z.object({
  mode: z.enum(['strict', 'pairs', 'groups', 'random']),
  seed: z.number().int().min(0).max(0xffffffff).optional(),
  manual: z.literal(true).optional(),
  order: z.array(Id),
});

/** Documents dont l'impression est suivie (docs/adr/0064) */
export const PrintedDocumentKindSchema = z.enum(['poolSheet', 'tableauMatchSheet', 'tableauTree']);
/** Sortie d'une impression : papier ou export PDF */
export const PrintOutputSchema = z.enum(['print', 'pdf']);

/** Types d'événements écrits par le moteur */
export const JOURNAL_EVENT = {
  fencerCheckedIn: 'FencerCheckedIn',
  fencerCheckedOut: 'FencerCheckedOut',
  scoreRecorded: 'ScoreRecorded',
  poolCompleted: 'PoolCompleted',
  tableauMatchDecided: 'TableauMatchDecided',
  tableauCompleted: 'TableauCompleted',
  fencerWithdrawn: 'FencerWithdrawn',
  fencerReinstated: 'FencerReinstated',
  poolsGenerated: 'PoolsGenerated',
  poolFencerAdded: 'PoolFencerAdded',
  poolRoundClosed: 'PoolRoundClosed',
  tableauStageClosed: 'TableauStageClosed',
  tableauGenerated: 'TableauGenerated',
  // Tour en vagues (docs/adr/0043, F4a) ; les anciens noms Rapieres* restent lus au rejeu
  poolWaveLaunched: 'PoolWaveLaunched',
  poolWavesEnded: 'PoolWavesEnded',
  rapieresWaveLaunched: 'RapieresWaveLaunched',
  rapieresWavesEnded: 'RapieresWavesEnded',
  scoreCleared: 'ScoreCleared',
  rankingAdjusted: 'RankingAdjusted',
  poolsSkipped: 'PoolsSkipped',
  tableauCleared: 'TableauCleared',
  // Squelette du tableau préparé pendant les poules (docs/adr/0126)
  tableauSkeletonCreated: 'TableauSkeletonCreated',
  tableauSkeletonDeleted: 'TableauSkeletonDeleted',
  rapieresTeamsUpdated: 'RapieresTeamsUpdated',
  groupSplitOff: 'GroupSplitOff',
  splitRankingImported: 'SplitRankingImported',
  teamPoolsGenerated: 'TeamPoolsGenerated',
  teamMatchScheduled: 'TeamMatchScheduled',
  teamTableauGenerated: 'TeamTableauGenerated',
  relayScoreRecorded: 'RelayScoreRecorded',
  relayReopened: 'RelayReopened',
  teamMatchDecided: 'TeamMatchDecided',
  teamFencerSubstituted: 'TeamFencerSubstituted',
  teamCardGiven: 'TeamCardGiven',
  relayCardGiven: 'RelayCardGiven',
  matchCardGiven: 'MatchCardGiven',
  matchCardCancelled: 'MatchCardCancelled',
  passivityCardGiven: 'PassivityCardGiven',
  teamCardCancelled: 'TeamCardCancelled',
  relayCardCancelled: 'RelayCardCancelled',
  teamWithdrawn: 'TeamWithdrawn',
  stripStartChanged: 'StripStartChanged',
  stripAvailabilityChanged: 'StripAvailabilityChanged',
  // Barrage des ex aequo à une barre (docs/adr/0049)
  barrageGenerated: 'BarrageGenerated',
  barrageCompleted: 'BarrageCompleted',
  // Impression ou export PDF de documents de l'épreuve (docs/adr/0064) : sans effet sur l'état
  documentPrinted: 'DocumentPrinted',
  // Escrime artistique (docs/adr/0088) : état rejoué par shared/domain/artistic
  ...ARTISTIC_EVENT,
} as const;

const member = <T extends string, P extends z.ZodType>(type: T, payload: P) =>
  z.object({ type: z.literal(type), schemaVersion: z.literal(1), payload });

/** Charge typée par type d'événement (schemaVersion 1) */
export const JournalEventBodySchema = z.discriminatedUnion('type', [
  member(JOURNAL_EVENT.fencerCheckedIn, z.object({ fencerId: Id })),
  member(JOURNAL_EVENT.fencerCheckedOut, z.object({ fencerId: Id })),
  member(
    JOURNAL_EVENT.scoreRecorded,
    z.object({
      matchId: Id,
      /** Match de poule ; absent au tableau */
      poolId: Id.optional(),
      /** Match d'une poule de barrage (docs/adr/0049) */
      barrageId: Id.optional(),
      scoreA: z.number(),
      scoreB: z.number(),
      winnerId: Id.nullable(),
      specialStatus: SpecialStatus.optional(),
      /** Tireur sanctionné par le statut spécial */
      fencerId: Id.nullable().optional(),
      /** Correction après tirage du tableau (#1996) : motif, tableau retiré ou gardé */
      correction: z.object({ reason: z.string(), rebuildTableau: z.boolean() }).optional(),
    })
  ),
  member(JOURNAL_EVENT.poolCompleted, z.object({ poolId: Id })),
  member(JOURNAL_EVENT.tableauMatchDecided, z.object({ matchId: Id, winnerId: Id })),
  // Tableaux séparés après les poules (docs/adr/0024) : group absent = tableau unique
  member(JOURNAL_EVENT.tableauCompleted, z.object({ group: Group.optional() })),
  // Retrait et réintégration d'un tireur (docs/adr/0016)
  member(
    JOURNAL_EVENT.fencerWithdrawn,
    z.object({
      fencerId: Id,
      reason: SpecialStatus,
      /** Exclusion sur carton noir (motif du rapport fédéral) */
      blackCard: z.boolean(),
      /** Match où le retrait a lieu ; null pour un retrait décidé à l'appel */
      matchId: Id.nullable(),
      /** Matchs perdus par le retrait */
      forfeitedMatchIds: z.array(Id),
    })
  ),
  // Tirage des poules (docs/adr/0017) : composition complète, rejouable sans graine
  member(
    JOURNAL_EVENT.poolsGenerated,
    z.object({
      round: z.number().int(),
      pools: z.array(
        z.object({
          poolId: Id,
          number: z.number().int(),
          strip: z.number().int().nullable(),
          /**
           * Poule dédoublée (docs/adr/0074 §3) : pistes dans l'ordre des séries ; champ
           * facultatif, absent = [strip]. Piste du k-ième match : strips[k mod N]
           */
          strips: z.array(z.number().int()).optional(),
          fencerIds: z.array(Id),
          /** Ordre des matchs */
          matches: z.array(z.object({ matchId: Id, fencerAId: Id, fencerBId: Id })),
        })
      ),
      /** Réglages de la préparation (docs/adr/0066) ; absent : inconnus */
      preparation: PoolPreparationPayload.optional(),
    })
  ),
  // Tireur ajouté à une poule lancée : ses matchs, dans l'ordre (docs/adr/0017)
  member(
    JOURNAL_EVENT.poolFencerAdded,
    z.object({
      poolId: Id,
      fencerId: Id,
      matches: z.array(z.object({ matchId: Id, fencerAId: Id, fencerBId: Id })),
    })
  ),
  // Clôture d'un tour de poules : qualifiés (dans l'ordre, seed du tour suivant), éliminés
  member(
    JOURNAL_EVENT.poolRoundClosed,
    z.object({
      round: z.number().int(),
      qualifierCount: z.number().int().nullable(),
      qualifiedIds: z.array(Id),
      eliminatedIds: z.array(Id),
    })
  ),
  // Tableau arrêté à N (docs/adr/0037) : restants par rang d'entrée, éliminés classés (Q5)
  member(
    JOURNAL_EVENT.tableauStageClosed,
    z.object({
      stopAt: z.number().int(),
      qualifiedIds: z.array(Id),
      eliminatedIds: z.array(Id),
    })
  ),
  // Tableau généré : placement complet (barrages, exemptions, rangs de sortie de poules) ;
  // tirage (mode, graine, ordre d'entrée tiré, docs/adr/0045)
  member(
    JOURNAL_EVENT.tableauGenerated,
    z.object({
      /** Tableaux séparés : groupe du tableau (docs/adr/0024) ; absent = tableau unique */
      group: Group.optional(),
      size: z.number().int(),
      thirdPlaceMatch: z.boolean(),
      playAllPositions: z.boolean(),
      /** Tournoi des rapières : mode de tableau (#1441) */
      rapieresTableauMode: z.enum(['normal', 'third', 'all', 'semis']).optional(),
      matches: z.array(
        z.object({
          matchId: Id,
          round: z.number().int(),
          position: z.number().int(),
          fencerAId: Id.nullable(),
          fencerBId: Id.nullable(),
          isBye: z.boolean(),
          seedA: z.number().nullable(),
          seedB: z.number().nullable(),
        })
      ),
      draw: TableauDrawPayload.optional(),
    })
  ),
  // Tour en vagues : vague lancée (0 = aucune), vagues arrêtées ou reprises (docs/adr/0043)
  member(
    JOURNAL_EVENT.poolWaveLaunched,
    z.object({ wave: z.number().int(), matchIds: z.array(Id) })
  ),
  member(JOURNAL_EVENT.poolWavesEnded, z.object({ ended: z.boolean() })),
  // Anciens événements des rapières : plus écrits, toujours lus au rejeu des épreuves enregistrées (docs/adr/0043, F4e)
  member(
    JOURNAL_EVENT.rapieresWaveLaunched,
    z.object({ wave: z.number().int(), matchIds: z.array(Id) })
  ),
  member(JOURNAL_EVENT.rapieresWavesEnded, z.object({ ended: z.boolean() })),
  // Score annulé : match de poule remis à jouer, ou match de tableau rouvert
  member(
    JOURNAL_EVENT.scoreCleared,
    z.object({ matchId: Id, poolId: Id.optional(), barrageId: Id.optional() })
  ),
  // Barrage des ex aequo à une barre (docs/adr/0049) : poule de barrage, ordre du barrage clos
  member(
    JOURNAL_EVENT.barrageGenerated,
    z.object({
      barrageId: Id,
      /** Phase dont le classement est coupé (identifiant de la formule) */
      phase: z.string(),
      /** Rang de la barre */
      bar: z.number().int(),
      /** Places à attribuer parmi les ex aequo */
      places: z.number().int(),
      fencerIds: z.array(Id),
      matches: z.array(z.object({ matchId: Id, fencerAId: Id, fencerBId: Id })),
      maxScore: z.number().int(),
    })
  ),
  member(
    JOURNAL_EVENT.barrageCompleted,
    z.object({ barrageId: Id, order: z.array(Id), drawn: z.boolean() })
  ),
  // Classement ajusté par le DT (ou recalculé) ; épreuve sans poules ; tableau retiré
  member(
    JOURNAL_EVENT.rankingAdjusted,
    z.object({
      ranking: z.array(
        z.object({ fencerId: Id, rank: z.number().int(), questPoints: z.number().nullable() })
      ),
    })
  ),
  member(JOURNAL_EVENT.poolsSkipped, z.object({ fencerIds: z.array(Id) })),
  member(JOURNAL_EVENT.tableauCleared, z.object({ group: Group.optional() })),
  member(JOURNAL_EVENT.tableauSkeletonCreated, z.object({ size: z.number().int().min(2) })),
  member(JOURNAL_EVENT.tableauSkeletonDeleted, z.object({})),
  // Composition des équipes des rapières : identifiants seulement (RGPD), non rejouable
  member(JOURNAL_EVENT.rapieresTeamsUpdated, z.object({ fencerIds: z.array(Id) })),
  member(
    JOURNAL_EVENT.fencerReinstated,
    z.object({ fencerId: Id, restoredStatus: z.string(), restoredMatchIds: z.array(Id) })
  ),
  // Tableaux séparés (docs/adr/0024) : groupe extrait dans une épreuve séparée (épreuve
  // d'origine), puis classement importé, premier fait de l'épreuve séparée ; même commandId
  member(
    JOURNAL_EVENT.groupSplitOff,
    z.object({ group: Group, targetCompetitionId: Id, fencerIds: z.array(Id) })
  ),
  member(
    JOURNAL_EVENT.splitRankingImported,
    z.object({
      sourceCompetitionId: Id,
      group: Group,
      ranking: z.array(z.object({ fencerId: Id, sourceFencerId: Id, rank: z.number().int() })),
    })
  ),
  // Épreuves par équipes (docs/adr/0024) : poules d'équipes tirées, puis chaque rencontre
  // avec ses relais fixés à la création (titulaires dans l'ordre de l'arme)
  member(
    JOURNAL_EVENT.teamPoolsGenerated,
    z.object({ pools: z.array(z.object({ number: z.number().int(), teamIds: z.array(Id) })) })
  ),
  member(
    JOURNAL_EVENT.teamMatchScheduled,
    z.object({
      matchId: Id,
      teamAId: Id,
      teamBId: Id,
      /** Poule de la rencontre ; null au tableau */
      pool: z.number().int().nullable(),
      /** Tour du tableau ; en poule, créneau du calendrier de l'arène Sabre Laser, sinon null */
      round: z.number().int().nullable(),
      /** Position au tableau ; null en poule */
      position: z.number().int().nullable(),
      relays: z.array(
        z.object({ relayId: Id, order: z.number().int(), fencerAId: Id, fencerBId: Id })
      ),
      /**
       * Tableau de classement de la rencontre (`<épreuve>-c<première place>`, docs/adr/0046) ;
       * absent : tableau principal (ou poule)
       */
      table: Id.optional(),
    })
  ),
  // Tableau d'équipes (lot E2) : placement complet du premier tour, exemptés compris ;
  // tour = nombre de rencontres du tour (taille / 2 au premier, 1 en finale) ; tirage (ADR-0045)
  member(
    JOURNAL_EVENT.teamTableauGenerated,
    z.object({
      size: z.number().int(),
      slots: z.array(
        z.object({
          round: z.number().int(),
          position: z.number().int(),
          teamAId: Id.nullable(),
          teamBId: Id.nullable(),
          isBye: z.boolean(),
        })
      ),
      draw: TableauDrawPayload.optional(),
    })
  ),
  // Relais : le fait est le score du relais, pas le cumul (calculé)
  member(
    JOURNAL_EVENT.relayScoreRecorded,
    z.object({
      matchId: Id,
      relayId: Id,
      scoreA: z.number().int().min(0),
      scoreB: z.number().int().min(0),
    })
  ),
  member(JOURNAL_EVENT.relayReopened, z.object({ matchId: Id, relayId: Id })),
  // Rencontre terminée ; vainqueur null : égalité admise en poule
  member(JOURNAL_EVENT.teamMatchDecided, z.object({ matchId: Id, winnerTeamId: Id.nullable() })),
  member(
    JOURNAL_EVENT.teamFencerSubstituted,
    z.object({
      matchId: Id,
      teamId: Id,
      outFencerId: Id,
      inFencerId: Id,
      relayIds: z.array(Id),
      /** Remplacement définitif : le tireur remplacé ne revient pas (o.99.6.b, ADR-0044) ; absent : non */
      final: z.boolean().optional(),
    })
  ),
  // Cartons des épreuves par équipes (docs/adr/0028) : identifiants et codes seulement ;
  // groupe, points et exclusion se recalculent du motif et de l'arme
  member(
    JOURNAL_EVENT.teamCardGiven,
    z.object({
      matchId: Id,
      teamId: Id,
      cardId: Id,
      type: TeamCardType,
      // Motif (ADR-0028 § 6, #2184) : `late_designation` (escalade) ou null (type choisi) ;
      // toujours écrit, absent d'un événement antérieur, lu `late_designation`
      reason: z.literal('late_designation').nullable().optional(),
    })
  ),
  member(
    JOURNAL_EVENT.relayCardGiven,
    z.object({
      matchId: Id,
      relayId: Id,
      fencerId: Id,
      cardId: Id,
      type: RelayCardType,
      /** Code CardReason ; null : carton imposé par l'appareil de piste, sans motif */
      reason: z.string().nullable(),
    })
  ),
  // Carton d'un match individuel (docs/adr/0104) : table match_cards
  member(
    JOURNAL_EVENT.matchCardGiven,
    z.object({
      matchId: Id,
      fencerId: Id,
      cardId: Id,
      type: z.enum(['white', 'yellow', 'red', 'black', 'p-red', 'p-black']),
      /** Code CardReason ; null : carton imposé par l'appareil de piste */
      reason: z.string().nullable(),
    })
  ),
  member(JOURNAL_EVENT.matchCardCancelled, z.object({ matchId: Id, cardId: Id })),
  // Carton P (t.124), donné aux deux équipes : team_match_cards, team_id NULL, type `p_…`
  member(
    JOURNAL_EVENT.passivityCardGiven,
    z.object({ matchId: Id, cardId: Id, type: z.enum(['yellow', 'red', 'black']) })
  ),
  member(JOURNAL_EVENT.teamCardCancelled, z.object({ matchId: Id, cardId: Id })),
  member(JOURNAL_EVENT.relayCardCancelled, z.object({ matchId: Id, relayId: Id, cardId: Id })),
  // Équipe retirée (o.99.7.a, abandon) ou exclue (o.99.7.b, noir individuel) ; la rencontre
  // perdue est décidée par TeamMatchDecided dans la même commande
  member(
    JOURNAL_EVENT.teamWithdrawn,
    z.object({ teamId: Id, matchId: Id, reason: z.enum(['exclusion', 'abandon']) })
  ),
  // Plan des pistes de l'épreuve (docs/adr/0015) : numéros seulement ; panne d'une journée =
  // un événement par épreuve, même commandId
  member(JOURNAL_EVENT.stripStartChanged, z.object({ start: z.number().int() })),
  member(
    JOURNAL_EVENT.stripAvailabilityChanged,
    z.object({ strip: z.number().int(), available: z.boolean() })
  ),
  // Impression (docs/adr/0064) : clés (poule, match, tableau) et empreintes opaques seulement
  member(
    JOURNAL_EVENT.documentPrinted,
    z.object({
      output: PrintOutputSchema,
      documents: z.array(
        z.object({ kind: PrintedDocumentKindSchema, key: Id, fingerprint: z.string() })
      ),
    })
  ),
  // Escrime artistique (docs/adr/0088) : identifiants et valeurs métier, aucune donnée personnelle
  member(
    JOURNAL_EVENT.profileSet,
    z.object({
      profileId: z.string(),
      n3Enabled: z.boolean().optional(),
      dropExtremes: z.boolean().optional(),
      /** Règlement personnalisé figé et sa révision (docs/adr/0125 § 5) ; absent : catalogue */
      rules: RulesProfileSchema.optional(),
      rulesRevision: z.number().int().min(1).optional(),
    })
  ),
  member(
    JOURNAL_EVENT.performanceRegistered,
    z.object({
      performanceId: Id,
      title: z.string(),
      order: z.number().int(),
      fencerIds: z.array(Id),
      category: z.enum(['duel', 'battle', 'ensemble']).optional(),
      /** Valeurs d'une chorégraphie importée ; absent : prestation saisie à la main */
      declared: DeclaredChoreographySchema.optional(),
    })
  ),
  // Déclaration à la main ou .chore rattaché (docs/adr/0127 § 4) ; sans tireurs : inchangés
  member(
    JOURNAL_EVENT.choreographyDeclared,
    z.object({
      performanceId: Id,
      declared: DeclaredChoreographySchema,
      fencerIds: z.array(Id).optional(),
    })
  ),
  member(
    JOURNAL_EVENT.elementsDeclared,
    z.object({
      performanceId: Id,
      elements: z.array(
        z.object({
          elementId: Id,
          type: z.enum([
            'isolated_move',
            'partial_block',
            'full_cell',
            'enriched_cell',
            'chained_cells',
          ]),
          cells: z.array(z.number().int()),
          baseValue: z.number(),
        })
      ),
      format: z.enum(['solo_short', 'solo_long', 'duo', 'group']).optional(),
    })
  ),
  member(
    JOURNAL_EVENT.juryComposed,
    z.object({
      judgeIds: z.array(Id),
      presidentId: Id.nullable(),
      // Juge → arbitre inscrit, identifiants seulement (docs/adr/0127 § 8) ; absent : juge sans nom
      refereeIds: z.record(Id, Id).optional(),
    })
  ),
  member(
    JOURNAL_EVENT.ballotSubmitted,
    z.object({
      performanceId: Id,
      program: z.enum(ARTISTIC_PROGRAMS),
      judgeId: Id,
      phrases: z.array(
        z.object({
          phraseId: Id,
          difficulty: z.enum(['simple', 'complex', 'advanced']),
          mark: z.number().nullable(),
          /** Note par critère (ADR-0125) ; absent : note unique */
          marks: z.record(z.string(), z.number().nullable()).optional(),
          missing: z.boolean().optional(),
        })
      ),
      criteria: z.record(z.string(), z.number().nullable()),
      /** Kata : cellules du règlement (ADR-0125) ; absent : autre discipline */
      cells: z.array(KataCellSchema).optional(),
      ballotVersion: z.number().int(),
    })
  ),
  member(
    JOURNAL_EVENT.ballotClosed,
    z.object({
      performanceId: Id,
      program: z.enum(ARTISTIC_PROGRAMS),
      judgeId: Id,
      ballotVersion: z.number().int(),
    })
  ),
  member(
    JOURNAL_EVENT.timeMarked,
    z.object({
      performanceId: Id,
      timekeeperId: Id,
      kind: z.enum(['performance_start', 'performance_end', 'opposition_start', 'opposition_stop']),
      at: z.number().int(),
      fighters: z.number().int().min(1).max(20).optional(),
    })
  ),
  member(
    JOURNAL_EVENT.timeMarksVoided,
    z.object({ performanceId: Id, timekeeperId: Id, scope: z.enum(['last', 'all']) })
  ),
  member(
    JOURNAL_EVENT.timeEntered,
    z.object({
      performanceId: Id,
      timekeeperId: Id,
      durationMs: z.number().int().min(0),
      oppositionMs: z.number().int().min(0),
    })
  ),
  member(
    JOURNAL_EVENT.penaltyReported,
    z.object({
      performanceId: Id,
      reportId: Id,
      program: z.enum(ARTISTIC_PROGRAMS),
      phraseId: Id.nullable(),
      elapsedMs: z.number().int().min(0).nullable(),
      color: z.enum(['yellow', 'red', 'black']),
      reason: z.string(),
      authorId: Id,
    })
  ),
  member(
    JOURNAL_EVENT.penaltyReportRevised,
    z.object({
      performanceId: Id,
      reportId: Id,
      phraseId: Id.nullable().optional(),
      elapsedMs: z.number().int().min(0).nullable().optional(),
      color: z.enum(['yellow', 'red', 'black']).optional(),
      reason: z.string().optional(),
      withdrawn: z.boolean().optional(),
    })
  ),
  member(
    JOURNAL_EVENT.incidentDecided,
    z.object({
      performanceId: Id,
      incidentId: z.string(),
      outcome: z.enum(['accepted', 'rejected']),
      points: z.number(),
      eliminated: z.boolean().optional(),
      authorityId: Id,
    })
  ),
  // Vote collégial (docs/adr/0127 § 11) : identifiants et codes fermés
  member(
    JOURNAL_EVENT.voteOpened,
    z.object({
      performanceId: Id,
      program: z.enum(ARTISTIC_PROGRAMS),
      phraseId: Id.nullable(),
      reason: z.string(),
    })
  ),
  member(
    JOURNAL_EVENT.voteCast,
    z.object({
      performanceId: Id,
      incidentId: z.string(),
      judgeId: Id,
      /** Toujours écrit ; retiré de la lecture hors du poste local (docs/adr/0097 § 3) */
      choice: z.enum(VOTE_CHOICES).optional(),
    })
  ),
  member(
    JOURNAL_EVENT.performanceReopened,
    z.object({
      performanceId: Id,
      reasonCode: z.enum(['judge_error', 'entry_error', 'protest', 'other']),
      authorityId: Id,
    })
  ),
  // Départage du jury (docs/adr/0127 § 12) : ordre voulu, identifiants seulement
  member(JOURNAL_EVENT.tieDecided, z.object({ performanceIds: z.array(Id), authorityId: Id })),
  // Ordre de passage posé ou tiré au sort (docs/adr/0127 § 5) : ordre obtenu, identifiants seulement
  member(
    JOURNAL_EVENT.runningOrderSet,
    z.object({
      performanceIds: z.array(Id),
      /** Ordre d'un seul programme (§ 6) ; absent : ordre de la prestation, qui vaut pour les deux */
      program: z.enum(ARTISTIC_PROGRAMS).optional(),
    })
  ),
  member(
    JOURNAL_EVENT.passageStatusChanged,
    z.object({
      performanceId: Id,
      program: z.enum(ARTISTIC_PROGRAMS),
      status: z.enum(PASSAGE_STATUSES),
    })
  ),
  member(
    JOURNAL_EVENT.penaltyDecided,
    z.object({
      performanceId: Id,
      decisionId: Id,
      points: z.number(),
      eliminated: z.boolean(),
      /** Pénalité à formule d'un règlement générique (ADR-0125) ; absents : montant décidé */
      reason: z.string().optional(),
      measure: z.number().min(0).optional(),
    })
  ),
  member(
    JOURNAL_EVENT.statusChanged,
    z.object({ performanceId: Id, status: z.enum(PERFORMANCE_STATUSES) })
  ),
]);
export type JournalEventBody = z.infer<typeof JournalEventBodySchema>;
export type JournalEventType = JournalEventBody['type'];

/** Origine d'une écriture */
/** Origine d'un fait ; `station` : poste distant connecté par un compte (docs/adr/0029) */
export const EventSourceSchema = z.enum([
  'screen',
  'mcp',
  'tablet',
  'cyrano',
  'opp2',
  'engine',
  'station',
]);
export type EventSource = z.infer<typeof EventSourceSchema>;

/** Événement tel que le contrat l'expose (épreuve implicite) */
export const JournalEventSchema = z.intersection(
  JournalEventBodySchema,
  z.object({
    /** Identifiant unique, stable entre postes */
    eventId: Id,
    /** Commune aux événements d'une même commande (corrélation, idempotence) */
    commandId: Id,
    /** Ordre local, croissant par épreuve */
    revision: z.number(),
    author: z.string().nullable(),
    source: EventSourceSchema,
    at: z.string(),
  })
);
export type JournalEvent = z.infer<typeof JournalEventSchema>;
