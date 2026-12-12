/**
 * BPM - Escrime - Poule préparée par le DT (composition de l'écran) et conflit de neutralité
 * d'un arbitre de poule : schémas de generatePools et d'assignReferees (docs/adr/0017, 0053).
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { Id } from './contractDef';

/** Numéro de piste */
export const StripNumber = z.number().int().min(1).max(999);
/** Pistes d'une poule dédoublée (docs/adr/0072), dans l'ordre des séries : 4 au plus */
export const poolStrips = (describe: string) =>
  z.array(StripNumber).min(1).max(4).optional().describe(describe);

export const NeutralityCriterion = z.enum(['club', 'nationality', 'region']);
/**
 * Raison d'avertir sur un arbitre prévu : neutralité (ADR-0014) ou arbitre occupé sur une autre
 * épreuve de la journée (#1714, amendement de l'ADR-0053)
 */
export const PoolRefereeConflictReason = z.enum([...NeutralityCriterion.options, 'busy_elsewhere']);

/** Poule préparée par le DT (écran) : generatePools, et assignReferees en aperçu (docs/adr/0053) */
export const PoolCompositionItem = z.object({
  poolId: Id,
  number: z.number().int().min(1),
  strip: z.number().int().min(1).nullable().optional(),
  strips: poolStrips(
    'Poule dédoublée : pistes de la poule (2 à 4, distinctes, 2 tireurs par piste), dans l’ordre des séries ; l’emporte sur strip, docs/adr/0072'
  ),
  fencerIds: z.array(Id).min(2).max(30),
  matches: z.array(z.object({ matchId: Id, fencerAId: Id, fencerBId: Id })).max(500),
  refereeIds: z
    // Plafond contrôlé par le moteur (maxRefereesPerPool) : refus invalid_composition (ADR-0053)
    .array(Id)
    .optional()
    .describe(
      'Arbitres prévus à la préparation, principal d’abord (au plus maxRefereesPerPool), docs/adr/0053'
    ),
});
/** Arbitre non neutre ou occupé ailleurs dans la journée : signalé sans refus (docs/adr/0014, 0053) */
export const PoolRefereeConflict = z.object({
  poolNumber: z.number().int(),
  refereeId: z.string(),
  reasons: z.array(PoolRefereeConflictReason),
});
