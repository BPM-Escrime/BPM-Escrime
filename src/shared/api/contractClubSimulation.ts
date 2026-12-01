/**
 * BPM - Escrime - Entrée de `simulateClubSeason` (club de démonstration, #2512, docs/adr/0022)
 * Bornes : celles du domaine (`CLUB_SIMULATION_LIMITS`).
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { CLUB_SIMULATION_LIMITS } from '../domain/clubSimulation/clubSimulation';

/** AAAA-MM-JJ : le domaine ignore une date invalide (aucune séance → refus) */
const IsoDate = z.string().max(10);
const SIM = CLUB_SIMULATION_LIMITS;
/** Club de démonstration (#2512) ; seed : même graine, même club */
export const ClubSimulationSchema = z.object({
  name: z.string().max(200),
  from: IsoDate,
  to: IsoDate,
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  memberCount: z.number().int().min(SIM.minMembers).max(SIM.maxMembers),
  attendanceRate: z.number().min(0.05).max(1),
  boutsPerMember: z.number().min(1).max(SIM.maxBoutsPerMember),
  weapon: z.enum(['E', 'F', 'S', 'L']),
  stripCount: z.number().int().min(1).max(SIM.maxStrips),
  holidays: z.boolean(),
  inventory: z.boolean(),
  seed: z.number().int().min(0).max(0xffffffff).optional(),
});
