/**
 * BPM - Escrime - Cellule d'un Kata dans un bulletin (docs/adr/0088, 0125 § 6) : identifiants du
 * règlement et nombres. Partagé par le contrat et l'événement `ArtisticBallotSubmitted`.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { NOT_ASSESSED } from '../domain/artistic/artistic.types';

const Key = z.string().max(100);

export const KataCellSchema = z.object({
  cellId: Key,
  /** Passage 1 : une passe à null n'est pas encore notée ; sans faute : « faults » vide */
  passes: z
    .array(
      z
        .object({
          missed: z.boolean().optional(),
          faults: z.record(Key, z.number().int().min(0).max(100)).optional(),
        })
        .nullable()
    )
    .max(20)
    .optional(),
  /** Passage 2 : note par critère */
  marks: z.record(Key, z.number().min(0).max(100).nullable()).optional(),
  /** Passage 2 : connexion déclarée vers la cellule suivante ; null : pas encore notée */
  connection: z
    .union([z.number().min(-10_000).max(10_000), z.literal(NOT_ASSESSED)])
    .nullable()
    .optional(),
});
