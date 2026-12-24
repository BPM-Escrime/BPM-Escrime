/**
 * BPM - Escrime - Bibliothèque de chorégraphies (#2164, docs/adr/0027 § 4) : fonctions du poste
 * sans journal (docs/adr/0022), droits du Mode Club, pas d'outil MCP.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { ChoreographySchema } from './choreographySchema';
import { command, Id, query } from './contractDef';
import { TECHNIQUE_LEVELS } from '../domain/choreography';
import { MAX_TERM_LENGTH, MAX_TERMS, TERM_KINDS } from '../domain/choreography/terms';
import type {
  ChoreographyFile,
  ChoreographyRecord,
  ChoreographySummary,
  ChoreographyVocabulary,
} from '../types/choreography';

const ChoreographyId = Id.describe('Identifiant de la chorégraphie (listChoreographies)');
const ClubId = Id.describe('Identifiant du club (listClubs)');
const Format = z.enum(['chore', 'bpchoreo']);
/** 4 Mo de texte en base64 (limite du lecteur .chore) */
const Content = z.string().max(6_000_000);

const Term = z.object({
  kind: z.enum(TERM_KINDS),
  label: z.string().max(MAX_TERM_LENGTH),
  level: z.enum(TECHNIQUE_LEVELS).optional(),
});

export const choreographyOperations = {
  getChoreographyVocabulary: query({
    description: 'Vocabulaire propre au club et niveaux par défaut des techniques.',
    input: z.object({ clubId: ClubId }),
    output: z.custom<ChoreographyVocabulary>(),
    permissions: ['club:read'],
  }),
  updateChoreographyVocabulary: command({
    description:
      'Remplace le vocabulaire du club. « expectedRevision » périmée : revision_conflict.',
    input: z.object({
      clubId: ClubId,
      terms: z.array(Term).max(MAX_TERMS),
      expectedRevision: z.number().int().min(0),
    }),
    output: z.custom<ChoreographyVocabulary>(),
    permissions: ['club:write'],
  }),
  importChoreographyVocabulary: command({
    description: 'Ajoute au vocabulaire du club les termes d’un OptionsMouvements.csv (contenu).',
    input: z.object({ clubId: ClubId, content: Content }),
    output: z.custom<ChoreographyVocabulary>(),
    permissions: ['club:write'],
  }),
  listChoreographies: query({
    description: 'Chorégraphies de la bibliothèque, d’un club ou toutes, sans leur document.',
    input: z.object({ clubId: ClubId.optional() }),
    output: z.custom<ChoreographySummary[]>(),
    permissions: ['club:read'],
  }),
  getChoreography: query({
    description: 'Une chorégraphie et son document.',
    input: z.object({ choreographyId: ChoreographyId }),
    output: z.custom<ChoreographyRecord | null>(),
    permissions: ['club:read'],
  }),
  createChoreography: command({
    description: 'Ajoute une chorégraphie à la bibliothèque.',
    input: z.object({ clubId: ClubId.nullable(), document: ChoreographySchema }),
    output: z.custom<ChoreographyRecord>(),
    permissions: ['club:write'],
  }),
  updateChoreography: command({
    description:
      'Remplace le document d’une chorégraphie. « expectedRevision » périmée : revision_conflict.',
    input: z.object({
      choreographyId: ChoreographyId,
      document: ChoreographySchema,
      expectedRevision: z.number().int().min(1),
    }),
    output: z.custom<ChoreographyRecord>(),
    permissions: ['club:write'],
  }),
  deleteChoreography: command({
    description: 'Supprime une chorégraphie.',
    input: z.object({ choreographyId: ChoreographyId }),
    output: z.object({ deleted: z.literal(true) }),
    permissions: ['club:write'],
  }),
  importChoreography: command({
    description:
      'Importe un fichier .chore (Éditeur Chorégraphique ASL-FFE) ou .bpchoreo, donné en contenu.',
    input: z.object({ clubId: ClubId.nullable(), format: Format, content: Content }),
    output: z.custom<ChoreographyRecord>(),
    permissions: ['club:write'],
  }),
  // Commande de lecture : ADR-0027 la nomme « export… », une requête commence par get ou list
  exportChoreography: command({
    description: 'Contenu du fichier .chore ou .bpchoreo d’une chorégraphie.',
    input: z.object({ choreographyId: ChoreographyId, format: Format }),
    output: z.custom<ChoreographyFile>(),
    permissions: ['club:read'],
  }),
};
