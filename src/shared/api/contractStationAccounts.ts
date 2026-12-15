/**
 * BPM - Escrime - Mode Client-Serveur (#1982, docs/adr/0029)
 * Serveur unique des postes clients (activation, port, HTTPS) et comptes créés sur le poste
 * serveur : identifiant, mot de passe, rôle, épreuves désignées. Fonction du poste
 * (docs/adr/0022) : droit station:admin, jamais servie sur le réseau, pas de journal, pas
 * d'outil MCP. Le mot de passe n'est jamais renvoyé.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { command, Id, query } from './contractDef';
import { CREATABLE_ROLES, type StationAccountView } from '../domain/stations/accounts';
import type { StationRole } from '../domain/stations/roles';
import type { StationServerStatus } from '../types/stationServer';

const Login = z.string().trim().min(2).max(40).describe('Identifiant du compte');
const Password = z.string().max(200).describe('Mot de passe (jamais renvoyé)');
const CompetitionIds = z
  .array(Id)
  .max(200)
  .describe('Épreuves désignées ; vide : toutes les épreuves du poste serveur');
const Account = z.custom<StationAccountView>();

export const stationAccountOperations = {
  getStationServerStatus: query({
    description:
      'Mode Client-Serveur du poste : activé, port demandé et écouté, HTTPS, adresse et empreinte du certificat (docs/adr/0029).',
    input: z.object({}),
    output: z.custom<StationServerStatus>(),
    permissions: ['station:admin'],
  }),
  updateStationServerSettings: command({
    description:
      'Active ou désactive le mode Client-Serveur, change son port (8065 par défaut, port libre suivant s’il est pris), HTTPS ou son activation au démarrage de l’application ; démarre, redémarre ou arrête le serveur.',
    input: z
      .object({
        enabled: z.boolean().optional(),
        port: z.number().int().min(1024).max(65535).optional(),
        useHttps: z.boolean().optional(),
        startAtLaunch: z.boolean().optional(),
      })
      .strict(),
    output: z.custom<StationServerStatus>(),
    permissions: ['station:admin'],
  }),
  listStationAccounts: query({
    description:
      'Comptes du multi-poste du poste serveur : identifiant, rôle, épreuves désignées (docs/adr/0029).',
    input: z.object({}),
    output: z.object({ accounts: z.array(Account) }),
    permissions: ['station:admin'],
  }),
  createStationAccount: command({
    description:
      'Crée un compte du multi-poste (rôle assistant) : identifiant unique, mot de passe robuste, épreuves désignées.',
    input: z.object({
      login: Login,
      password: Password,
      role: z.enum(CREATABLE_ROLES as [StationRole, ...StationRole[]]).default('assistant'),
      competitionIds: CompetitionIds.optional(),
    }),
    output: Account,
    permissions: ['station:admin'],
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
    permissions: ['station:admin'],
  }),
  deleteStationAccount: command({
    description: 'Supprime un compte et ferme ses sessions ouvertes.',
    input: z.object({ accountId: Id }),
    output: z.object({ deleted: z.literal(true) }),
    permissions: ['station:admin'],
  }),
};
