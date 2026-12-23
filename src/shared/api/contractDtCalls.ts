/**
 * BPM - Escrime - Appels du DT (docs/adr/0059 §2) : donnée de l'épreuve, plus fonction du poste.
 * Registre en mémoire du moteur, sans journal ni base (un appel n'est pas un fait de la
 * compétition). Droit de saisie de la piste (groupe OU de l'ADR-0054 § 5), sans bail : un poste
 * client voit et acquitte les appels, relayés au poste serveur comme toute opération d'épreuve.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { command, CompetitionId, GROUPE_SAISIE, Id, query, subscription } from './contractDef';

const Nothing = z.void();
const ArenaId = Id.describe('Identifiant de l’arène (« arena1 », listRemoteArenas)');

/** Appel du DT en cours : identifiants seulement (type du domaine : DtCall) */
const DtCallSchema = z.object({
  id: z.string(),
  competitionId: z.string(),
  arenaId: z.string(),
  arenaNumber: z.number().nullable(),
  matchNumber: z.number().nullable(),
  reason: z.enum(['black_card', 'abandon', 'material', 'other']).nullable(),
  fencerId: z.string().nullable(),
  timestamp: z.number(),
});

export const dtCallOperations = {
  listDtCalls: query({
    description:
      'Appels du DT en cours dans l’épreuve (carton noir, abandon, interruption signalés par la tablette ou l’appareil de piste), du plus ancien au plus récent : arène, numéro de piste et de match, motif, tireur (identifiant), heure. Identifiants seulement.',
    input: z.object({ competitionId: CompetitionId }),
    output: z.array(DtCallSchema),
    permissions: [GROUPE_SAISIE],
    mcp: { name: 'list_dt_calls', title: 'Appels du DT en cours' },
  }),
  acknowledgeDtCall: command({
    description:
      'Acquitte l’appel du DT d’une arène : retiré des appels en cours sur tous les postes, la tablette de la piste est prévenue. Aucun appel en cours sur l’arène : rien ne change.',
    input: z.object({ competitionId: CompetitionId, arenaId: ArenaId }),
    output: Nothing,
    permissions: [GROUPE_SAISIE],
    mcp: { name: 'acknowledge_dt_call', title: 'Acquitter un appel du DT', idempotent: true },
  }),
  onDtCalls: subscription({
    description:
      'Appel du DT levé, annulé par la tablette ou acquitté : `{ change, call }`, identifiants seulement. Sans `competitionId` : toutes les épreuves.',
    input: z.object({ competitionId: CompetitionId.optional() }),
    output: z.object({
      change: z.enum(['raised', 'cancelled', 'acknowledged']),
      call: DtCallSchema,
    }),
    permissions: [GROUPE_SAISIE],
  }),
};
