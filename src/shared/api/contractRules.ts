/**
 * BPM - Escrime - Règlements artistiques du poste (#3081, docs/adr/0125 § 6) : fonctions du poste,
 * sans journal (docs/adr/0022), sans outil MCP. Officiels en lecture seule.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { command, Id, query } from './contractDef';
import { RulesProfileSchema } from './rulesProfileSchema';
import type { RulesProfileRecord, RulesProfileSummary } from '../types/rulesProfile';
import type { DataFile } from '../types/dataFile';

const ProfileId = Id.describe('Identifiant du règlement (listRulesProfiles)');
/** 100 Mio en base64 (docs/adr/0021) ; au-delà de 256 Ko le lecteur refuse par `invalid_file` */
const Content = z.string().max(140_000_000).describe('Contenu du fichier .choreg en base64');

export const rulesOperations = {
  listRulesProfiles: query({
    description:
      'Règlements artistiques du poste, sans leur document : officiels au format générique, puis personnalisés.',
    input: z.object({}),
    output: z.custom<RulesProfileSummary[]>(),
    permissions: ['station:admin'],
  }),
  getRulesProfile: query({
    description: 'Un règlement artistique et son document ; null : inconnu.',
    input: z.object({ profileId: ProfileId }),
    output: z.custom<RulesProfileRecord | null>(),
    permissions: ['station:admin'],
  }),
  duplicateRulesProfile: command({
    description:
      'Copie un règlement (officiel ou personnalisé) en règlement personnalisé ; les règles non confirmées sont gardées.',
    input: z.object({
      profileId: ProfileId,
      name: z.string().trim().min(1).max(200).optional().describe('Absent : nom de la source'),
    }),
    output: z.custom<RulesProfileRecord>(),
    permissions: ['station:admin'],
  }),
  updateRulesProfile: command({
    description:
      'Remplace le document entier d’un règlement personnalisé (celui de « document.id »). Officiel, ou règle non confirmée retirée : station_refused. « expectedRevision » périmée : revision_conflict.',
    input: z.object({
      document: RulesProfileSchema,
      expectedRevision: z.number().int().min(1),
    }),
    output: z.custom<RulesProfileRecord>(),
    permissions: ['station:admin'],
  }),
  deleteRulesProfile: command({
    description: 'Supprime un règlement personnalisé. Officiel : station_refused.',
    input: z.object({ profileId: ProfileId }),
    output: z.object({ deleted: z.literal(true) }),
    permissions: ['station:admin'],
  }),
  importRulesProfile: command({
    description:
      'Importe un fichier .choreg (256 Ko au plus, en contenu) comme nouveau règlement personnalisé, sans rien écraser. Fichier refusé : invalid_file.',
    input: z.object({ content: Content }),
    output: z.custom<RulesProfileRecord>(),
    permissions: ['station:admin'],
  }),
  // Commande de lecture : ADR-0125 la nomme « export… », une requête commence par get ou list
  exportRulesProfile: command({
    description: 'Contenu du fichier .choreg d’un règlement, en base64.',
    input: z.object({ profileId: ProfileId }),
    output: z.custom<DataFile>(),
    permissions: ['station:admin'],
  }),
};
