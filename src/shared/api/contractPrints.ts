/**
 * BPM - Escrime - Contrat : suivi des impressions (#2603, docs/adr/0064)
 * recordPrint (journal DocumentPrinted : identifiants et empreintes), listPrints (dernière
 * impression et dernier PDF par empreinte). Empreintes : shared/domain/printing.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import {
  CommandId,
  CompetitionId,
  DryRun,
  ExpectedRevision,
  GROUPE_COMPETITION,
  Revision,
  command,
  query,
} from './contractDef';
import { PrintedDocumentKindSchema, PrintOutputSchema } from './events';

const PrintedDocumentSchema = z.object({
  kind: PrintedDocumentKindSchema,
  key: z.string().trim().min(1).max(200).describe('Poule, match, ou tableau (main, groupe)'),
  fingerprint: z.string().trim().min(1).max(64).describe('Empreinte du document imprimé'),
});

export const PrintRecordSchema = PrintedDocumentSchema.extend({
  output: PrintOutputSchema,
  at: z.string(),
  author: z.string().nullable(),
  source: z.string(),
});

export const printOperations = {
  recordPrint: command({
    description:
      'Enregistre l’impression (ou l’export PDF) de feuilles de poule, de feuilles de match du tableau ou de l’arbre, avec l’empreinte de chaque document (docs/adr/0064). Journal : DocumentPrinted.',
    input: z.object({
      competitionId: CompetitionId,
      output: PrintOutputSchema.describe('print : papier ; pdf : export PDF'),
      documents: z.array(PrintedDocumentSchema).min(1).max(500),
      dryRun: DryRun,
      expectedRevision: ExpectedRevision,
      commandId: CommandId,
    }),
    output: z.object({ dryRun: z.boolean(), recorded: z.number().int(), revision: Revision }),
    // Ne change pas la structure : pas dans la liste fermée structure:write (ADR-0029)
    permissions: [GROUPE_COMPETITION],
  }),
  listPrints: query({
    description:
      'Impressions enregistrées d’une épreuve (docs/adr/0064) : pour chaque document (feuille de poule, feuille de match, arbre) et chaque empreinte, la dernière impression et le dernier export PDF, avec heure, auteur et source. Une empreinte différente de celle du document courant signale un document modifié depuis l’impression.',
    input: z.object({ competitionId: CompetitionId }),
    output: z.object({ prints: z.array(PrintRecordSchema) }),
    permissions: ['competition:read'],
    mcp: { name: 'list_prints', title: 'Impressions de l’épreuve' },
  }),
};
