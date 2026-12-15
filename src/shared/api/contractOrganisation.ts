/**
 * BPM - Escrime - Indicateurs d'organisation d'une épreuve (lecture) : statistiques des
 * arbitres, horodatage des matchs, événements des saisies distantes. Extraits de contract.ts
 * (plafond de taille du fichier), sans changement d'opération.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { CompetitionId, query } from './contractDef';

export const organisationOperations = {
  listRefereeStats: query({
    description:
      'Statistiques des arbitres d’une épreuve : matchs arbitrés, durée moyenne, cartons, appels au DT, repos moyen entre deux matchs.',
    input: z.object({ competitionId: CompetitionId }),
    output: z.array(
      z.object({
        refereeId: z.string(),
        refereeName: z.string(),
        matchesCount: z.number(),
        averageDuration: z.number(),
        cardsYellow: z.number(),
        cardsRed: z.number(),
        cardsBlack: z.number(),
        dtCalls: z.number(),
        averageRestSeconds: z.number(),
      })
    ),
    permissions: ['competition:read'],
    mcp: { name: 'list_referee_stats', title: 'Statistiques des arbitres' },
  }),

  listMatchTimings: query({
    description:
      'Horodatage des matchs d’une épreuve (début, fin, durée, piste, arbitre) pour les indicateurs d’organisation.',
    input: z.object({ competitionId: CompetitionId }),
    output: z.array(
      z.object({
        matchId: z.string(),
        poolId: z.string().nullable(),
        tableId: z.string().nullable(),
        fencerAId: z.string().nullable(),
        fencerBId: z.string().nullable(),
        status: z.string(),
        strip: z.number().nullable(),
        refereeId: z.string().nullable(),
        startTime: z.string().nullable(),
        endTime: z.string().nullable(),
        duration: z.number().nullable(),
      })
    ),
    permissions: ['competition:read'],
    mcp: { name: 'list_match_timings', title: 'Horodatage des matchs' },
  }),

  listRemoteEvents: query({
    description:
      'Événements des saisies distantes d’une épreuve : appels au DT, déconnexions, synchronisations hors ligne, erreurs de synchronisation.',
    input: z.object({ competitionId: CompetitionId }),
    output: z.array(
      z.object({
        id: z.string(),
        competitionId: z.string(),
        type: z.enum(['dt_call', 'disconnect', 'offline_sync', 'sync_error']),
        arenaId: z.string().nullable(),
        matchId: z.string().nullable(),
        refereeId: z.string().nullable(),
        detail: z.string().nullable(),
        createdAt: z.string(),
      })
    ),
    permissions: ['competition:read'],
    mcp: { name: 'list_remote_events', title: 'Événements des saisies distantes' },
  }),
};
