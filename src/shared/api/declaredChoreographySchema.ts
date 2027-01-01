/**
 * BPM - Escrime - Valeurs déclarées par un .chore (docs/adr/0089) ou à la main (docs/adr/0127
 * § 4) : nombres et codes de listes fermées, jamais de texte libre. Partagé par le contrat et les
 * événements `ArtisticPerformanceRegistered` et `ArtisticChoreographyDeclared`.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { KATA_FORMS, SEQUENCE_PROGRAMS } from '../domain/choreography/choreography.types';

const Phrases = z.array(
  z.object({
    difficulty: z.enum(['simple', 'complex', 'advanced']).nullable(),
    program: z.enum(SEQUENCE_PROGRAMS).nullable(),
  })
);
const Cells = z.array(z.object({ form: z.enum(KATA_FORMS).nullable(), connected: z.boolean() }));

export const DeclaredChoreographySchema = z.object({
  durationMs: z.number().int().nullable(),
  oppositionMs: z.number().int().nullable(),
  phrases: z.number().int(),
  fighters: z.number().int(),
  phraseList: Phrases.optional(),
  cells: Cells.optional(),
});

const Ms = z.number().int().min(0).nullable();

/** Saisie à la main : mêmes champs, bornés (200 phrases et 200 cellules, ADR-0089 § 5) */
export const DeclaredChoreographyInput = DeclaredChoreographySchema.extend({
  durationMs: Ms,
  oppositionMs: Ms,
  phrases: z.number().int().min(0),
  fighters: z.number().int().min(0),
  phraseList: Phrases.max(200).optional(),
  cells: Cells.max(200).optional(),
});
