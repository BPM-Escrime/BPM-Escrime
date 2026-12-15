/**
 * BPM - Escrime - Opérations d'avancement des épreuves (#2533, docs/adr/0062)
 * Lecture seule : une ligne par épreuve pour la carte d'accueil, outil MCP en lecture.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { query, CompetitionId } from './contractDef';

/** Avancement d'une épreuve sur sa carte d'accueil (docs/adr/0062) */
export const CompetitionProgressSchema = z.object({
  competitionId: CompetitionId,
  phase: z.object({
    kind: z.enum(['not_started', 'check_in', 'pools', 'tableau', 'placement', 'finished']),
    round: z.number().int().optional(),
    tableauSize: z.number().int().optional(),
  }),
  matchesEntered: z.number().int().nullable(),
  matchesTotal: z.number().int().nullable(),
});
export type CompetitionProgressDTO = z.infer<typeof CompetitionProgressSchema>;

export const progressOperations = {
  listCompetitionProgress: query({
    description:
      'Avancement de chaque épreuve du poste (docs/adr/0062, #2533) : phase en cours (la première non terminée : poules, barrages, tableau…) et matchs saisis / total de cette phase, pour la carte d’accueil. Une ligne par épreuve, une seule requête.',
    input: z.object({}),
    output: z.array(CompetitionProgressSchema),
    permissions: ['competition:read'],
    mcp: { name: 'list_competition_progress', title: 'Avancement des épreuves' },
  }),
} as const;
