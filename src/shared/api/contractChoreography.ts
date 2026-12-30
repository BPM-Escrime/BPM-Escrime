/**
 * BPM - Escrime - Bibliothèque de chorégraphies (#2164, docs/adr/0027 § 4) : fonctions du poste
 * sans journal (docs/adr/0022), droits du Mode Club, pas d'outil MCP.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { ChoreographySchema, ChoreographyTermSchema } from './choreographySchema';
import { command, Id, query } from './contractDef';
import { MAX_TERMS } from '../domain/choreography/terms';
import type {
  ChoreographyFile,
  ChoreographyRecord,
  ChoreographySummary,
  ChoreographyVocabulary,
} from '../types/choreography';

const ChoreographyId = Id.describe('Identifiant de la chorégraphie (listChoreographies)');
const ClubId = Id.describe('Identifiant du club (listClubs)');
const Format = z.enum(['chore', 'bpchoreo', 'xlsx']);
/** 4 Mo de fichier en base64 (limite du lecteur .chore) */
const Content = z.string().max(6_000_000);

export const choreographyOperations = {
  getChoreographyVocabulary: query({
    description:
      'Vocabulaire propre au club (clubId nul : celui du poste) et niveaux par défaut des techniques.',
    input: z.object({ clubId: ClubId.nullable() }),
    output: z.custom<ChoreographyVocabulary>(),
    mcp: { name: 'get_choreography_vocabulary', title: 'Vocabulaire de chorégraphie' },
    permissions: ['club:read'],
  }),
  updateChoreographyVocabulary: command({
    description:
      'Remplace le vocabulaire du club ou du poste. « expectedRevision » périmée : revision_conflict.',
    input: z.object({
      clubId: ClubId.nullable(),
      terms: z.array(ChoreographyTermSchema).max(MAX_TERMS),
      expectedRevision: z.number().int().min(0),
    }),
    output: z.custom<ChoreographyVocabulary>(),
    permissions: ['club:write'],
  }),
  importChoreographyVocabulary: command({
    description:
      'Ajoute au vocabulaire du club ou du poste les termes d’un OptionsMouvements.csv (contenu).',
    input: z.object({ clubId: ClubId.nullable(), content: Content }),
    output: z.custom<ChoreographyVocabulary>(),
    permissions: ['club:write'],
  }),
  listChoreographies: query({
    description: 'Chorégraphies de la bibliothèque, d’un club ou toutes, sans leur document.',
    input: z.object({ clubId: ClubId.optional() }),
    output: z.custom<ChoreographySummary[]>(),
    mcp: { name: 'list_choreographies', title: 'Bibliothèque de chorégraphies' },
    permissions: ['club:read'],
  }),
  getChoreography: query({
    description: 'Une chorégraphie et son document.',
    input: z.object({ choreographyId: ChoreographyId }),
    output: z.custom<ChoreographyRecord | null>(),
    mcp: { name: 'get_choreography', title: 'Lire une chorégraphie', omit: ['license'] },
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
      'Importe un fichier .chore (Éditeur Chorégraphique ASL-FFE), .bpchoreo ou .xlsx (modèle FFE d’escrime artistique), donné en contenu.',
    input: z.object({
      clubId: ClubId.nullable(),
      format: Format,
      content: Content,
      title: z.string().max(200).optional().describe('Titre d’un import .xlsx, qui n’en porte pas'),
    }),
    output: z.custom<ChoreographyRecord>(),
    permissions: ['club:write'],
  }),
  // Commande de lecture : ADR-0027 la nomme « export… », une requête commence par get ou list
  exportChoreography: command({
    description:
      'Contenu du fichier .chore, .bpchoreo ou .xlsx (escrime artistique seulement) d’une chorégraphie.',
    input: z.object({ choreographyId: ChoreographyId, format: Format }),
    output: z.custom<ChoreographyFile>(),
    permissions: ['club:read'],
  }),
};
