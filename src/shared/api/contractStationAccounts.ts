/**
 * BPM - Escrime - Comptes du multi-poste (#1982, docs/adr/0029, lot 3)
 * Créés sur le poste serveur : identifiant, mot de passe, rôle, épreuves désignées. Fonction du
 * poste (docs/adr/0022) : droit station:admin, jamais servie sur le réseau, pas de journal, pas
 * d'outil MCP. Le mot de passe n'est jamais renvoyé.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { command, Id, query } from './contractDef';
import type { StationAccountView } from '../domain/stations/accounts';

const Login = z.string().trim().min(2).max(40).describe('Identifiant du compte');
const Password = z.string().max(200).describe('Mot de passe (jamais renvoyé)');
const CompetitionIds = z
  .array(Id)
  .max(200)
  .describe('Épreuves désignées ; vide : toutes les épreuves du poste serveur');
const Account = z.custom<StationAccountView>();

export const stationAccountOperations = {
  listStationAccounts: query({
    description:
      'Comptes du multi-poste du poste serveur : identifiant, rôle, épreuves désignées (docs/adr/0029).',
    input: z.object({}),
    output: z.object({ accounts: z.array(Account) }),
    permission: 'station:admin',
  }),
  createStationAccount: command({
    description:
      'Crée un compte du multi-poste (rôle assistant) : identifiant unique, mot de passe robuste, épreuves désignées.',
    input: z.object({
      login: Login,
      password: Password,
      role: z.enum(['assistant']).default('assistant'),
      competitionIds: CompetitionIds.optional(),
    }),
    output: Account,
    permission: 'station:admin',
  }),
  updateStationAccount: command({
    description:
      'Modifie un compte : identifiant, épreuves désignées, mot de passe (ferme ses sessions ouvertes).',
    input: z.object({
      accountId: Id,
      login: Login.optional(),
      password: Password.optional(),
      competitionIds: CompetitionIds.optional(),
    }),
    output: Account,
    permission: 'station:admin',
  }),
  deleteStationAccount: command({
    description: 'Supprime un compte et ferme ses sessions ouvertes.',
    input: z.object({ accountId: Id }),
    output: z.object({ deleted: z.literal(true) }),
    permission: 'station:admin',
  }),
};
