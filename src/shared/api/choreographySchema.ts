/**
 * BPM - Escrime - Schéma du document chorégraphie (docs/adr/0027 § 2), pour les opérations du
 * contrat à venir. Ajouter un champ facultatif ne change pas `schemaVersion`.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import {
  MAX_TERM_LENGTH,
  MAX_TERMS,
  normalizeTerms,
  TERM_KINDS,
  type ChoreographyTerm,
} from '../domain/choreography/terms';
import {
  CHOREOGRAPHY_DISCIPLINES,
  CHOREOGRAPHY_SCHEMA_VERSION,
  MOVE_ROLES,
  SEQUENCE_TYPES,
  TECHNIQUE_LEVELS,
  type Choreography,
} from '../domain/choreography';

const Name = z.string().max(200);
const LongText = z.string().max(5000);
const FighterId = z.number().int().min(1);
const Time = z.number().int().nonnegative();

const HandSchema = z.object({ technique: Name, zone: Name, target: z.number().int().min(0) });

const MoveSchema = z.object({
  fighterId: FighterId,
  rightHand: HandSchema,
  leftHand: HandSchema,
  footwork: Name,
  force: Name,
  comment: LongText,
  role: z.enum(MOVE_ROLES).optional(),
  level: z.enum(TECHNIQUE_LEVELS).optional(),
  imposed: z.object({ form: Name, brick: Name, pass: Name }).optional(),
});

const SequenceSchema = z.object({
  type: z.enum(SEQUENCE_TYPES),
  description: LongText,
  startMs: Time.optional(),
  endMs: Time.optional(),
  pauseMs: Time.optional(),
  actions: z.array(z.object({ moves: z.array(MoveSchema).max(100) })).max(500),
});

export const ChoreographySchema: z.ZodType<Choreography> = z.object({
  schemaVersion: z.literal(CHOREOGRAPHY_SCHEMA_VERSION),
  discipline: z.enum(CHOREOGRAPHY_DISCIPLINES),
  title: Name,
  plot: LongText,
  club: Name,
  duration: Name,
  opposition: Name,
  ensemble: z.boolean(),
  fighters: z
    .array(
      z.object({
        id: FighterId,
        lastName: Name,
        firstName: Name,
        license: Name,
        captain: z.boolean(),
      })
    )
    .max(100)
    .refine(
      list => new Set(list.map(f => f.id)).size === list.length,
      'fighter ids must be unique'
    ),
  assistants: z
    .array(z.object({ lastName: Name, firstName: Name, license: Name, role: Name }))
    .max(100),
  sequences: z.array(SequenceSchema).max(200),
});

/** Document JSON d'une sauvegarde → document validé (même règle qu'à chaque écriture) */
export function parseChoreographyJson(json: string): Choreography {
  try {
    return ChoreographySchema.parse(JSON.parse(json));
  } catch {
    throw new Error('Sauvegarde invalide : chorégraphie illisible');
  }
}

export const ChoreographyTermSchema = z.object({
  kind: z.enum(TERM_KINDS),
  label: z.string().max(MAX_TERM_LENGTH),
  level: z.enum(TECHNIQUE_LEVELS).optional(),
});

/** Lecture des documents d'une sauvegarde .bpclub (même règle qu'à chaque écriture) */
export const choreographyBackupReader = {
  choreography: parseChoreographyJson,
  vocabulary(json: string): ChoreographyTerm[] {
    try {
      return normalizeTerms(z.array(ChoreographyTermSchema).max(MAX_TERMS).parse(JSON.parse(json)));
    } catch {
      throw new Error('Sauvegarde invalide : vocabulaire illisible');
    }
  },
};
