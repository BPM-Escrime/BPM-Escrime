/**
 * BPM - Escrime - Comptes du multi-poste, version 2 (#2526, docs/adr/0054 §§ 2, 3, 4 et 6)
 * Liste de rôles (système ou personnalisés), portées, attributions directes (permission en plus
 * ou retrait explicite), règle anti-escalade. Règle pure : ni React, ni Electron, ni Node, ni base ;
 * l'heure et les identifiants sont fournis par l'appelant. Le fichier du poste est dans
 * src/main/stationAccounts.ts.
 * Licensed under GPL-3.0
 */
import {
  acceptsScope,
  PERMISSIONS,
  permissionRisk,
  scopeWithin,
  type PermissionId,
  type Scope,
} from './permissions';
import {
  SYSTEM_ROLE_PERMISSIONS,
  type EffectiveAccount,
  type Grant,
  type StationAccount,
  type StationRole,
} from './roles';

/** Rôle personnalisé (ADR-0054 § 2) : nom, description, permissions du catalogue */
export interface CustomRole {
  id: string;
  name: string;
  description: string;
  permissions: PermissionId[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Attribution directe (ADR-0054 § 4) : une permission en plus, ou un retrait explicite, sur
 * une portée ; porte la date et le compte qui l'a faite.
 */
export interface DirectGrant {
  id: string;
  kind: 'grant' | 'revoke';
  permission: PermissionId;
  scope: Scope;
  at: string;
  by: string;
}

/** Accès d'un compte de version 2 ; tout est facultatif pour lire un compte de version 1 */
export interface AccountAccess {
  /** Rôles système (leur nom) ou personnalisés (leur identifiant) ; absent : [role] */
  roleIds?: readonly string[];
  /** Portées du compte ; absent : dérivées de competitionIds et arena ; vide : tout le poste */
  scopes?: readonly Scope[];
  directGrants?: readonly DirectGrant[];
  /** Permissions des rôles personnalisés du compte, résolues à la lecture du fichier */
  customPermissions?: readonly PermissionId[];
}

export interface StationAccountV2 extends StationAccount, AccountAccess {}

/** Bornes techniques du fichier du poste (pas des règles métier) */
export const ROLE_NAME_MAX = 60;
export const ROLE_DESCRIPTION_MAX = 200;
export const MAX_CUSTOM_ROLES = 100;
export const MAX_DIRECT_GRANTS = 200;

/**
 * Permissions jamais accordables à un rôle personnalisé ni par attribution : les fonctions du
 * poste (`station:admin`, `remote:admin`). `club:*` l'est depuis l'amendement du 2026-12-15
 * (ADR-0054 § 1) ; `station:manage_accounts` aussi.
 */
const NEVER_GRANTABLE: ReadonlySet<PermissionId> = new Set<PermissionId>([
  'station:admin',
  'remote:admin',
]);

export function isGrantablePermission(permission: string): permission is PermissionId {
  return (
    Object.prototype.hasOwnProperty.call(PERMISSIONS, permission) &&
    !NEVER_GRANTABLE.has(permission as PermissionId)
  );
}

export function isSystemRoleId(id: string): id is StationRole {
  return Object.prototype.hasOwnProperty.call(SYSTEM_ROLE_PERMISSIONS, id);
}

/** Permissions d'une liste, sans doublon ni inconnue ; null si l'une n'est pas accordable */
export function cleanPermissions(input: readonly string[]): PermissionId[] | null {
  const seen = new Set<PermissionId>();
  for (const p of input) {
    if (!isGrantablePermission(p)) return null;
    seen.add(p);
  }
  return [...seen];
}

const ROLE_NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} ._'’()-]{0,59}$/u;

export function isValidRoleName(name: string): boolean {
  const n = name.trim().normalize('NFC');
  return n.length >= 2 && n.length <= ROLE_NAME_MAX && ROLE_NAME_PATTERN.test(n);
}

/** Forme comparée des noms de rôle : sans espaces de bord, casse ignorée */
export function normalizeRoleName(name: string): string {
  return name.trim().normalize('NFC').toLocaleLowerCase('fr');
}

/** Rôles d'un compte : sa liste, sinon son seul rôle de la version 1 */
export function accountRoleIds(account: StationAccountV2): readonly string[] {
  return account.roleIds ?? [account.role];
}

/** Rôle système le plus large d'une liste (champ `role` hérité) ; sans rôle système : `public` */
const ROLE_ORDER: readonly StationRole[] = [
  'admin',
  'dayDirector',
  'competitionDirector',
  'assistant',
  'checkIn',
  'clubManager',
  'referee',
  'public',
];
export function primaryRole(roleIds: readonly string[]): StationRole {
  return ROLE_ORDER.find(r => roleIds.includes(r)) ?? 'public';
}

/** Portées d'un compte de la version 1 : épreuves désignées, ou l'arène de l'arbitre */
export function legacyScopes(account: StationAccount): Scope[] {
  if (account.role === 'referee') {
    return account.arena === undefined ? [] : [{ type: 'arena', id: String(account.arena) }];
  }
  return account.competitionIds.map(id => ({ type: 'competition', id }));
}

/** Champs hérités (competitionIds, arena) d'une liste de portées, pour l'affichage et le jeton */
export function legacyFields(scopes: readonly Scope[]): {
  competitionIds: string[];
  arena?: number;
} {
  const competitionIds: string[] = [];
  let arena: number | undefined;
  for (const s of scopes) {
    if (s.type === 'competition') competitionIds.push(s.id);
    else if (s.type === 'arena' && arena === undefined && /^\d+$/.test(s.id)) arena = Number(s.id);
  }
  return { competitionIds, ...(arena === undefined ? {} : { arena }) };
}

const sameScope = (a: Scope, b: Scope) =>
  a.type === b.type && (a.type === 'station' || (b.type !== 'station' && a.id === b.id));

function pushGrant(grants: Grant[], grant: Grant): void {
  if (!grants.some(g => g.permission === grant.permission && sameScope(g.scope, grant.scope))) {
    grants.push(grant);
  }
}

/**
 * Permissions effectives d'un compte (ADR-0054 §§ 2 à 4) : l'union des permissions de ses
 * rôles sur ses portées (vide : tout le poste), plus ses attributions, moins ses retraits. Le
 * rôle arbitre ne vaut que sur une arène ou une piste. Une permission n'est accordée que sur les
 * types de portée que le catalogue accepte ; les lectures valent partout (ADR-0029).
 * Un compte de version 1 donne les mêmes décisions que `effectiveAccount` (test de parité).
 */
export function effectiveAccountV2(account: StationAccountV2): EffectiveAccount {
  const roleIds = accountRoleIds(account);
  const scopes = account.scopes ?? legacyScopes(account);
  const wide: readonly Scope[] = scopes.length === 0 ? [{ type: 'station' }] : scopes;
  const grants: Grant[] = [];
  const withdrawals: Grant[] = [];

  // Compte limité à des armes : `club:read` suit la portée d'arme au lieu de valoir sur le poste
  const weaponLimited = scopes.some(s => s.type === 'weapon');
  const add = (permission: PermissionId, on: readonly Scope[]) => {
    if (permissionRisk(permission) === 'read' && !(weaponLimited && isClubPermission(permission))) {
      pushGrant(grants, { permission, scope: { type: 'station' } });
      return;
    }
    for (const scope of on) {
      if (acceptsScope(permission, scope.type)) pushGrant(grants, { permission, scope });
    }
  };

  for (const id of roleIds) {
    if (!isSystemRoleId(id)) continue;
    const on =
      id === 'referee' ? scopes.filter(s => s.type === 'arena' || s.type === 'piste') : wide;
    for (const permission of SYSTEM_ROLE_PERMISSIONS[id]) add(permission, on);
  }
  for (const permission of account.customPermissions ?? []) {
    if (isGrantablePermission(permission)) add(permission, wide);
  }

  for (const d of account.directGrants ?? []) {
    if (d.kind === 'grant') {
      if (isGrantablePermission(d.permission) && acceptsScope(d.permission, d.scope.type)) {
        pushGrant(grants, { permission: d.permission, scope: d.scope });
      }
    } else {
      withdrawals.push({ permission: d.permission, scope: d.scope });
    }
  }

  return {
    id: account.id,
    grants,
    withdrawals,
    managesLeases: rolesManageLeases(roleIds),
  };
}

/** Épreuves qu'un compte voit : toutes, ou l'ensemble de ses portées d'épreuve */
export type CompetitionVisibility = 'all' | ReadonlySet<string>;

/**
 * Visibilité du compte (ADR-0029, amendée le 2026-12-15) : les épreuves de ses portées ; toutes
 * si l'une de ses permissions d'écriture porte sur la portée `station`, si l'une de ses portées
 * n'est ni `station` ni `competition` (arène), ou si aucune de ses permissions ne s'accorde à une épreuve (lecture seule, gestionnaire de club).
 */
export function visibleCompetitions(account: StationAccountV2): CompetitionVisibility {
  const ids = new Set<string>();
  for (const { permission, scope } of effectiveAccountV2(account).grants) {
    // Une portée d'arme limite les données du Club, pas les épreuves
    if (scope.type === 'weapon') continue;
    if (scope.type === 'competition') ids.add(scope.id);
    else if (scope.type !== 'station' || permissionRisk(permission) !== 'read') return 'all';
  }
  return ids.size === 0 ? 'all' : ids;
}

const idOfScope = (scope: Scope): string => ('id' in scope ? scope.id : '');
const isClubPermission = (permission: PermissionId): boolean => permission.startsWith('club:');

/** Armes du Mode Club qu'un compte voit : toutes, ou l'ensemble de ses portées d'arme */
export type ClubWeaponVisibility = 'all' | ReadonlySet<string>;

/**
 * Visibilité du Mode Club par arme (ADR-0054 § 3, amendée le 2026-12-16) : toutes les armes si
 * une permission `club:*` porte sur la portée `station` ; sinon les armes de ses portées
 * `weapon`. Sans permission du Club, aucune arme.
 */
export function visibleClubWeapons(
  account: StationAccountV2,
  permission: 'club:read' | 'club:write' = 'club:read'
): ClubWeaponVisibility {
  const weapons = new Set<string>();
  const effective = effectiveAccountV2(account);
  // Un retrait explicite l'emporte (ADR-0054 § 4) : sur le poste, toutes les armes ; sur une arme, celle-ci
  const withdrawn = effective.withdrawals.filter(w => w.permission === permission);
  if (withdrawn.some(w => w.scope.type === 'station')) return new Set();
  const gone = new Set(
    withdrawn.filter(w => w.scope.type === 'weapon').map(w => idOfScope(w.scope))
  );
  for (const { permission: granted, scope } of effective.grants) {
    if (granted !== permission) continue;
    if (scope.type === 'station') return 'all';
    if (scope.type === 'weapon' && !gone.has(scope.id)) weapons.add(scope.id);
  }
  return weapons;
}

/** Donnée d'une arme : visible si l'arme est celle du compte, ou si aucune arme n'est précisée */
export const canSeeClubWeapon = (
  visibility: ClubWeaponVisibility,
  weapon: string | null | undefined
): boolean => visibility === 'all' || !weapon || visibility.has(weapon);

/** Élève : visible si sa liste d'armes est vide (toutes) ou en contient une du compte */
export const canSeeClubMember = (
  visibility: ClubWeaponVisibility,
  weapons: readonly string[] | null | undefined
): boolean =>
  visibility === 'all' || !weapons || weapons.length === 0 || weapons.some(w => visibility.has(w));

export const canSeeCompetition = (visibility: CompetitionVisibility, id: string): boolean =>
  visibility === 'all' || visibility.has(id);

/** Le compte porte-t-il ce rôle système ? */
export function hasSystemRole(account: StationAccountV2, role: StationRole): boolean {
  return accountRoleIds(account).includes(role);
}

/**
 * Rôle `admin` sur tout le poste : seul cas où les fonctions du poste sont servies (ADR-0060).
 * Un rôle `admin` limité à une portée ne les ouvre pas.
 */
export function isStationAdmin(account: StationAccountV2): boolean {
  return hasSystemRole(account, 'admin') && (account.scopes ?? legacyScopes(account)).length === 0;
}

/**
 * Anti-escalade (ADR-0054 § 2) : le compte détient la permission sur une portée qui inclut la
 * cible, sans retrait explicite de cette permission. Conservateur : un doute donne « non ».
 */
export function canGrantStrict(manager: EffectiveAccount, grant: Grant): boolean {
  if (!acceptsScope(grant.permission, grant.scope.type)) return false;
  if (manager.withdrawals.some(w => w.permission === grant.permission)) return false;
  return manager.grants.some(
    g => g.permission === grant.permission && scopeWithin(grant.scope, g.scope)
  );
}

/** Peut-on définir un rôle avec ces permissions ? Chacune est détenue, sur une portée quelconque */
export function canDefineRole(
  manager: EffectiveAccount,
  permissions: readonly PermissionId[]
): boolean {
  return permissions.every(
    p =>
      isGrantablePermission(p) &&
      !manager.withdrawals.some(w => w.permission === p) &&
      manager.grants.some(g => g.permission === p)
  );
}

/** Le gestionnaire s'est-il vu retirer cette permission, sur n'importe quelle portée ? (doute = refus) */
function withdrawnBy(manager: EffectiveAccount, permission: PermissionId): boolean {
  return manager.withdrawals.some(w => w.permission === permission);
}

/** Portées d'une attribution de rôle : celles du compte, ou tout le poste si la liste est vide */
function assignmentScopes(scopes: readonly Scope[]): readonly Scope[] {
  return scopes.length === 0 ? [{ type: 'station' }] : scopes;
}

/**
 * Peut-on attribuer ces permissions sur ces portées ? Chaque couple permission × portée que le
 * catalogue accepte doit être inclus dans ce que le gestionnaire détient ; les lectures valent
 * sur le poste (ADR-0029) et ne limitent pas.
 */
export function canAssign(
  manager: EffectiveAccount,
  permissions: readonly PermissionId[],
  scopes: readonly Scope[]
): boolean {
  for (const permission of permissions) {
    if (permissionRisk(permission) === 'read' && !isClubPermission(permission)) {
      // Les lectures valent sur le poste et ne limitent pas, sauf retrait explicite du gestionnaire
      // (`club:read` suit l'arme : un gestionnaire limité à des armes ne l'étend pas au poste)
      if (withdrawnBy(manager, permission)) return false;
      continue;
    }
    for (const scope of assignmentScopes(scopes)) {
      if (!acceptsScope(permission, scope.type)) continue;
      if (!canGrantStrict(manager, { permission, scope })) return false;
    }
  }
  return true;
}

/** Ces rôles confèrent-ils la gestion des baux (`admin`, `dayDirector`) ? */
export function rolesManageLeases(roleIds: readonly string[]): boolean {
  return roleIds.includes('admin') || roleIds.includes('dayDirector');
}

/** Permissions d'une liste de rôles (système ou personnalisés), sans doublon */
export function rolePermissions(
  roleIds: readonly string[],
  customRoles: readonly CustomRole[]
): PermissionId[] {
  const out = new Set<PermissionId>();
  for (const id of roleIds) {
    if (isSystemRoleId(id)) for (const p of SYSTEM_ROLE_PERMISSIONS[id]) out.add(p);
    else for (const p of customRoles.find(r => r.id === id)?.permissions ?? []) out.add(p);
  }
  return [...out];
}

/**
 * Peut-on gérer ce compte (le modifier, le supprimer, changer son mot de passe) ? Chaque
 * permission qu'il détient doit l'être aussi, sur une portée incluse, par le gestionnaire.
 */
export function canManageAccount(manager: EffectiveAccount, target: EffectiveAccount): boolean {
  // La gestion des baux n'est pas une permission du catalogue : on ne gère pas qui en a plus que soi
  if (target.managesLeases && !manager.managesLeases) return false;
  return target.grants.every(g =>
    permissionRisk(g.permission) === 'read'
      ? !withdrawnBy(manager, g.permission)
      : canGrantStrict(manager, { permission: g.permission, scope: g.scope })
  );
}
