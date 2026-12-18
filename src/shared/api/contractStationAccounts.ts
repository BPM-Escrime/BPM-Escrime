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
import { CREATABLE_ROLES } from '../domain/stations/accounts';
import { CLUB_WEAPON_IDS } from '../domain/stations/clubWeapons';
import { PERMISSIONS, type PermissionId } from '../domain/stations/permissions';
import type { StationRole } from '../domain/stations/roles';
import type { StationServerStatus } from '../types/stationServer';

const Login = z.string().trim().min(2).max(40).describe('Identifiant du compte');
const Password = z.string().max(200).describe('Mot de passe (jamais renvoyé)');
const CompetitionIds = z
  .array(Id)
  .max(200)
  .describe('Épreuves désignées ; vide : toutes les épreuves du poste serveur');

const RoleId = z
  .string()
  .min(1)
  .max(80)
  .describe('Rôle système ou identifiant de rôle personnalisé');
const RoleIds = z.array(RoleId).min(1).max(20).describe('Liste de rôles du compte (ADR-0054 § 2)');
export const ScopeSchema = z.union([
  z.object({ type: z.literal('station') }).strict(),
  z
    .object({
      type: z.enum([
        'competition',
        'phase',
        'pool',
        'tableau_round',
        'piste',
        'arena',
        'match',
        'weapon',
      ]),
      id: z.string().min(1).max(80),
    })
    .strict()
    .refine(s => s.type !== 'weapon' || (CLUB_WEAPON_IDS as readonly string[]).includes(s.id), {
      message: 'Arme inconnue (E, F, S, L, C ou A)',
    }),
]);
const Scopes = z
  .array(ScopeSchema)
  .max(200)
  .describe('Portées du compte ; vide : tout le poste (ADR-0054 § 3)');
const PermissionIdOut = z.enum(Object.keys(PERMISSIONS) as [PermissionId, ...PermissionId[]]);
const SystemRoleName = z.enum([
  'admin',
  'dayDirector',
  'competitionDirector',
  'assistant',
  'checkIn',
  'clubManager',
  'referee',
  'public',
]);
const DirectGrantOut = z.object({
  id: z.string(),
  kind: z.enum(['grant', 'revoke']),
  permission: PermissionIdOut,
  scope: ScopeSchema,
  at: z.string(),
  by: z.string(),
});
/** Compte sans mot de passe (ADR-0054 § 2-4) ; champs hérités `role`, `competitionIds`, `arena` */
const Account = z.object({
  id: z.string(),
  login: z.string(),
  role: SystemRoleName,
  competitionIds: z.array(z.string()),
  arena: z.number().int().optional(),
  roleIds: z.array(z.string()).optional(),
  scopes: z.array(ScopeSchema).optional(),
  directGrants: z.array(DirectGrantOut).optional(),
  customPermissions: z.array(PermissionIdOut).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
const Role = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  permissions: z.array(PermissionIdOut),
  createdAt: z.string(),
  updatedAt: z.string(),
});
const AuditEntryOut = z.object({
  at: z.string(),
  account: z.string(),
  session: z.string(),
  command: z.string(),
  permission: z.string(),
  scope: z.string(),
  decision: z.enum(['permission_denied', 'scope_denied', 'lease_required', 'changed']),
});
const PermissionName = z
  .string()
  .min(1)
  .max(80)
  .describe('Permission du catalogue (listPermissions)');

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
    permissions: ['station:manage_accounts'],
  }),
  createStationAccount: command({
    description:
      'Crée un compte du multi-poste : identifiant unique, mot de passe robuste, rôle système ou liste de rôles, portées (ADR-0054).',
    input: z.object({
      login: Login,
      password: Password,
      role: z.enum(CREATABLE_ROLES as [StationRole, ...StationRole[]]).default('assistant'),
      competitionIds: CompetitionIds.optional(),
      roleIds: RoleIds.optional(),
      scopes: Scopes.optional(),
    }),
    output: Account,
    permissions: ['station:manage_accounts'],
  }),
  updateStationAccount: command({
    description:
      'Modifie un compte : identifiant, rôles, portées, attributions annulées, mot de passe (ferme ses sessions ouvertes).',
    input: z.object({
      accountId: Id,
      login: Login.optional(),
      password: Password.optional(),
      competitionIds: CompetitionIds.optional(),
      roleIds: RoleIds.optional(),
      scopes: Scopes.optional(),
      cancelGrantIds: z.array(Id).max(200).optional().describe('Attributions directes à annuler'),
    }),
    output: Account,
    permissions: ['station:manage_accounts'],
  }),
  deleteStationAccount: command({
    description: 'Supprime un compte et ferme ses sessions ouvertes.',
    input: z.object({ accountId: Id }),
    output: z.object({ deleted: z.literal(true) }),
    permissions: ['station:manage_accounts'],
  }),
  getDefaultAccountRole: query({
    description:
      'Rôle présélectionné à la création d’un compte (réglage du poste serveur, défaut assistant) ; ne donne aucun droit tout seul (ADR-0096 § 2).',
    input: z.object({}),
    output: z.object({ roleId: z.string() }),
    permissions: ['station:manage_accounts'],
  }),
  setDefaultAccountRole: command({
    description:
      'Règle le rôle présélectionné à la création d’un compte : un rôle système sauf admin, ou un rôle personnalisé sans permission station:* ni remote:*. Refus : permission_denied ou role_not_found.',
    input: z.object({ roleId: z.string().trim().min(1).max(64) }),
    output: z.object({ roleId: z.string() }),
    permissions: ['station:manage_accounts'],
  }),
  listRoles: query({
    description:
      'Rôles personnalisés du multi-poste ; les 8 rôles système, non modifiables, sont fixés par le catalogue (ADR-0054 § 2).',
    input: z.object({}),
    output: z.object({
      roles: z.array(Role),
      systemRoles: z
        .array(z.object({ id: SystemRoleName, permissions: z.array(PermissionIdOut) }))
        .describe('Les 8 rôles système et leurs permissions, en lecture seule'),
    }),
    permissions: ['station:manage_accounts'],
  }),
  createRole: command({
    description:
      'Crée un rôle personnalisé : nom, description, permissions du catalogue incluses dans celles de l’appelant (anti-escalade).',
    input: z.object({
      name: z.string().trim().min(2).max(60),
      description: z.string().max(200).optional(),
      permissions: z.array(PermissionName).min(1).max(200),
    }),
    output: Role,
    permissions: ['station:manage_accounts'],
  }),
  updateRole: command({
    description: 'Modifie un rôle personnalisé (nom, description, permissions).',
    input: z.object({
      roleId: Id,
      name: z.string().trim().min(2).max(60).optional(),
      description: z.string().max(200).optional(),
      permissions: z.array(PermissionName).min(1).max(200).optional(),
    }),
    output: Role,
    permissions: ['station:manage_accounts'],
  }),
  deleteRole: command({
    description: 'Supprime un rôle personnalisé qu’aucun compte ne porte.',
    input: z.object({ roleId: Id }),
    output: z.object({ deleted: z.literal(true) }),
    permissions: ['station:manage_accounts'],
  }),
  listPermissions: query({
    description:
      'Catalogue des permissions : identifiant, risque, types de portée acceptés, accordable à un rôle personnalisé ou non (ADR-0054 § 1).',
    input: z.object({}),
    output: z.object({
      permissions: z.array(
        z.object({
          id: z.string(),
          risk: z.string(),
          scopes: z.array(z.string()),
          grantable: z.boolean(),
        })
      ),
    }),
    permissions: ['station:admin'],
  }),
  listStationAudit: query({
    description:
      'Journal de sécurité du poste : refus d’accès et changements de comptes, de rôles et d’attributions, les plus récents d’abord ; identifiants seulement (ADR-0054 § 8).',
    input: z.object({ limit: z.number().int().min(1).max(1000).optional() }),
    output: z.object({ entries: z.array(AuditEntryOut) }),
    permissions: ['station:admin'],
  }),
  grantStationAccount: command({
    description:
      'Accorde à un compte une permission en plus de ses rôles, sur une portée (attribution directe datée, ADR-0054 § 4).',
    input: z.object({ accountId: Id, permission: PermissionName, scope: ScopeSchema }),
    output: Account,
    permissions: ['station:manage_accounts'],
  }),
  revokeStationAccount: command({
    description:
      'Retire à un compte une permission sur une portée : le retrait explicite l’emporte sur ses rôles (ADR-0054 § 4).',
    input: z.object({ accountId: Id, permission: PermissionName, scope: ScopeSchema }),
    output: Account,
    permissions: ['station:manage_accounts'],
  }),
};
