/**
 * BPM - Escrime - Valeurs déclarées par un .chore (docs/adr/0089) : nombres et codes de listes
 * fermées, jamais de texte libre. Partagé par le contrat et l'événement
 * `ArtisticPerformanceRegistered`.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { KATA_FORMS, SEQUENCE_PROGRAMS } from '../domain/choreography/choreography.types';

export const DeclaredChoreographySchema = z.object({
  durationMs: z.number().int().nullable(),
  oppositionMs: z.number().int().nullable(),
  phrases: z.number().int(),
  fighters: z.number().int(),
  phraseList: z
    .array(
      z.object({
        difficulty: z.enum(['simple', 'complex', 'advanced']).nullable(),
        program: z.enum(SEQUENCE_PROGRAMS).nullable(),
      })
    )
    .optional(),
  cells: z
    .array(z.object({ form: z.enum(KATA_FORMS).nullable(), connected: z.boolean() }))
    .optional(),
});
