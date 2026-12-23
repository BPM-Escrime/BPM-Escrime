/**
 * BPM - Escrime - Comptes du multi-poste (#1982, docs/adr/0029, lot 3)
 * Fichier du poste serveur <userData>/station-accounts.json (pas de migration SQL) : identifiant,
 * rôle, épreuves désignées, mot de passe haché (scrypt, comme le serveur distant). Sessions en
 * mémoire : jeton de 8 h, révoqué quand le compte est supprimé ou son mot de passe changé.
 * Licensed under GPL-3.0
 */
import fs from 'fs';
import path from 'path';
import { randomBytes, randomUUID } from 'crypto';
import {
  assertPasswordStrength,
  hashPassword,
  verifyPasswordAsync,
  TOKEN_TTL_MS,
} from './remote/auth';
import { CLUB_WEAPON_IDS } from '../shared/domain/stations/clubWeapons';
import { logger, LogCategory } from '../shared/services/logger';
import { CommandError } from './engine/commands/context';
import {
  accountRoleIds,
  isSystemRoleId,
  isGrantablePermission,
  cleanPermissions,
  hasSystemRole,
  legacyFields,
  legacyScopes,
  primaryRole,
  rolePermissions,
  type CustomRole,
  ROLE_DESCRIPTION_MAX,
  MAX_CUSTOM_ROLES,
  MAX_DIRECT_GRANTS,
  isValidRoleName,
  normalizeRoleName,
  type DirectGrant,
} from '../shared/domain/stations/accountsV2';
import {
  acceptsScope,
  PERMISSIONS,
  SCOPE_TYPES,
  type Scope,
} from '../shared/domain/stations/permissions';
import {
  cleanCompetitionIds,
  CREATABLE_ROLES,
  isValidLogin,
  normalizeLogin,
  type StationAccountView,
} from '../shared/domain/stations/accounts';
import type { StationRole } from '../shared/domain/stations/roles';
import type { AuditEntry } from '../shared/domain/stations/audit';
import type { AdminPasswordOutcome } from '../shared/domain/stations/initialPassword';

const FILE = 'station-accounts.json';
/** Compte initial du mode --server (ADR-0060) : identifiant et mot de passe par défaut */
export const INITIAL_LOGIN = 'admin';
const INITIAL_PASSWORD = 'admin';
/** Sessions ouvertes au plus, tous comptes confondus (borne mémoire) */
const MAX_SESSIONS = 200;
/** Haché d'un mot de passe inconnu : même coût de calcul pour un identifiant inexistant */
const DUMMY_HASH = hashPassword(randomBytes(16).toString('hex'));

/** Fichier version 2 (ADR-0054 § 6) ; la version 1 est un tableau de comptes */
const FILE_VERSION = 2;

interface StoredAccount extends StationAccountView {
  passwordHash: string;
  /** Compte initial du mode --server : mot de passe à changer avant toute session (ADR-0060) */
  mustChangePassword?: boolean;
}

interface Session {
  accountId: string;
  sessionId: string;
  expiresAt: number;
}

export interface AccountInput {
  login: string;
  password: string;
  role: StationRole;
  competitionIds?: string[];
  /** Liste de rôles (système ou personnalisés) ; défaut : [role] (ADR-0054 § 2) */
  roleIds?: string[];
  /** Portées ; liste vide : tout le poste (ADR-0054 § 3) */
  scopes?: Scope[];
}

export interface RoleInput {
  name: string;
  description?: string;
  permissions: string[];
}

export interface GrantInput {
  kind: 'grant' | 'revoke';
  permission: string;
  scope: Scope;
}

export interface AccountPatch {
  login?: string;
  /** Nouveau mot de passe : ferme les sessions du compte */
  password?: string;
  competitionIds?: string[];
  roleIds?: string[];
  scopes?: Scope[];
  /** Attributions directes à annuler (identifiants) */
  cancelGrantIds?: string[];
}

export interface StationSession {
  token: string;
  sessionId: string;
  expiresAt: number;
}

export interface StationAccounts {
  /**
   * Comptes du poste. `withHidden` : y compris le compte `admin` du mode `--server`, gardé dans le
   * fichier mais inutilisable hors `--server` ; réservé au poste local (fenêtre), qui l'affiche
   * pour qu'on puisse le voir et le gérer (ADR-0060 : il reste inutilisable hors `--server`)
   */
  list(withHidden?: boolean): StationAccountView[];
  /** Mode multi-poste actif : au moins un compte */
  hasAccounts(): boolean;
  get(id: string): StationAccountView | null;
  create(input: AccountInput): StationAccountView;
  update(id: string, patch: AccountPatch): StationAccountView;
  remove(id: string): void;
  /** Rôles personnalisés (ADR-0054 § 2) */
  roles(): CustomRole[];
  createRole(input: RoleInput): CustomRole;
  updateRole(id: string, patch: Partial<RoleInput>): CustomRole;
  deleteRole(id: string): void;
  /** Attribution directe : permission en plus ou retrait explicite, sur une portée (ADR-0054 § 4) */
  addGrant(accountId: string, input: GrantInput, by: string): StationAccountView;
  /** Compte dont l'identifiant et le mot de passe concordent, sinon null */
  authenticate(login: unknown, password: unknown): Promise<StationAccountView | null>;
  openSession(accountId: string): StationSession;
  /** Session valide et compte encore présent, sinon null */
  resolveSession(token: unknown): { account: StationAccountView; sessionId: string } | null;
  /** Prévenu quand les sessions d'un compte sont fermées (sockets à déconnecter) */
  onRevoked(listener: (accountId: string) => void): () => void;
  /**
   * Mode --server (ADR-0060) : crée le compte initial `admin` / `admin`, marqué à changer, si le
   * poste n'a aucun compte. Ne recrée rien tant qu'un compte existe.
   */
  ensureInitialAccount(): void;
  /**
   * Image Raspberry Pi (docs/adr/0075 § 2, 4, 6) : pose un mot de passe choisi par l'appareil pour
   * `admin`, haché, avec la marque « à changer ». `init` n'agit que si le poste n'a aucun compte
   * (premier démarrage) ; `reset` régénère le mot de passe de `admin` et ne le recrée que si
   * aucun compte n'existe. Refus si le fichier est illisible ou si un autre compte existe sans `admin`.
   */
  setAdminPassword(password: string, mode: 'init' | 'reset'): AdminPasswordOutcome;
  /** Le compte attend encore son changement de mot de passe (compte initial) */
  requiresPasswordChange(accountId: string): boolean;
  /** Un compte initial attend encore son changement de mot de passe */
  initialPasswordPending(): boolean;
  /**
   * Changement du mot de passe du compte initial : identifiant et mot de passe actuel vérifiés,
   * nouveau mot de passe robuste et différent de « admin ». Null si les identifiants ne
   * concordent pas ou si le compte n'attend pas de changement.
   */
  changeInitialPassword(
    login: unknown,
    password: unknown,
    newPassword: unknown
  ): Promise<StationAccountView | null>;
}

type FileState = 'absent' | 'empty' | 'present' | 'unreadable';

interface Parsed {
  state: FileState;
  accounts: StoredAccount[];
  roles: CustomRole[];
  /** Comptes du fichier écartés à la lecture (illisibles) : signalés, copie avant réécriture */
  dropped: number;
}

const isScope = (s: unknown): s is Scope =>
  !!s &&
  typeof s === 'object' &&
  (SCOPE_TYPES as readonly unknown[]).includes((s as Scope).type) &&
  ((s as Scope).type === 'station' || typeof (s as { id?: unknown }).id === 'string') &&
  // Une arme inconnue serait une portée qui ne couvre rien : doute = refus
  ((s as Scope).type !== 'weapon' ||
    (CLUB_WEAPON_IDS as readonly unknown[]).includes((s as { id?: unknown }).id));

/** Échec de lecture signalé (ADR-0054 § 6) : le poste ne sert alors aucun compte */
const warnUnreadable = () =>
  logger.warn(
    LogCategory.SYSTEM,
    '[Comptes] station-accounts.json illisible ou de version inconnue : aucun compte servi'
  );

/** Compte du fichier (v1 ou v2) mis sous la forme interne ; null si inexploitable */
function normalize(raw: unknown): StoredAccount | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  if (typeof a.id !== 'string' || typeof a.login !== 'string') return null;
  if (typeof a.passwordHash !== 'string') return null;
  let roleIds: string[];
  let scopes: Scope[];
  if (Array.isArray(a.roleIds)) {
    roleIds = a.roleIds.filter((r): r is string => typeof r === 'string');
    if (roleIds.length === 0) return null;
    // Un doute donne un refus : portées absentes ou invalides → compte écarté, pas tout le poste
    if (!Array.isArray(a.scopes) || !a.scopes.every(isScope)) return null;
    scopes = a.scopes;
  } else {
    // Version 1 : rôle unique et épreuves désignées, lus tels quels (aucun droit gagné)
    if (typeof a.role !== 'string' || !isSystemRoleId(a.role)) return null;
    // Un doute donne un refus : épreuves illisibles → compte écarté, pas tout le poste
    if (!Array.isArray(a.competitionIds) || !a.competitionIds.every(c => typeof c === 'string')) {
      return null;
    }
    roleIds = [a.role as string];
    scopes = legacyScopes({
      id: a.id,
      role: a.role as StationRole,
      competitionIds: a.competitionIds as string[],
      ...(typeof a.arena === 'number' ? { arena: a.arena } : {}),
    });
  }
  const formed = (g: unknown) =>
    !!g &&
    typeof g === 'object' &&
    typeof (g as DirectGrant).id === 'string' &&
    ((g as DirectGrant).kind === 'grant' || (g as DirectGrant).kind === 'revoke') &&
    typeof (g as DirectGrant).permission === 'string' &&
    typeof (g as DirectGrant).at === 'string' &&
    typeof (g as DirectGrant).by === 'string' &&
    isScope((g as DirectGrant).scope);
  // Un retrait illisible ferait revenir la permission retirée : doute = compte écarté
  if (
    Array.isArray(a.directGrants) &&
    a.directGrants.some(g => !formed(g) && (g as { kind?: unknown } | null)?.kind === 'revoke')
  ) {
    return null;
  }
  const directGrants = Array.isArray(a.directGrants)
    ? (a.directGrants.filter(
        g =>
          !!g &&
          typeof g === 'object' &&
          typeof (g as DirectGrant).id === 'string' &&
          ((g as DirectGrant).kind === 'grant' || (g as DirectGrant).kind === 'revoke') &&
          typeof (g as DirectGrant).permission === 'string' &&
          typeof (g as DirectGrant).at === 'string' &&
          typeof (g as DirectGrant).by === 'string' &&
          // Un doute à la lecture donne un refus : permission du poste jamais accordable écartée
          ((g as DirectGrant).kind === 'revoke' ||
            isGrantablePermission((g as DirectGrant).permission)) &&
          isScope((g as DirectGrant).scope)
      ) as DirectGrant[])
    : [];
  const str = (v: unknown) => (typeof v === 'string' ? v : new Date(0).toISOString());
  return {
    id: a.id,
    login: a.login,
    passwordHash: a.passwordHash,
    ...(a.mustChangePassword === true ? { mustChangePassword: true } : {}),
    createdAt: str(a.createdAt),
    updatedAt: str(a.updatedAt),
    roleIds,
    scopes,
    directGrants,
    role: primaryRole(roleIds),
    ...legacyFields(scopes),
  };
}

const isCustomRole = (r: unknown): r is CustomRole =>
  !!r &&
  typeof r === 'object' &&
  typeof (r as CustomRole).id === 'string' &&
  typeof (r as CustomRole).name === 'string' &&
  Array.isArray((r as CustomRole).permissions) &&
  // Jamais accordables par un rôle personnalisé (ADR-0054 § 1) : le rôle entier est écarté
  cleanPermissions((r as CustomRole).permissions) !== null;

/**
 * Lecture du fichier. Absent : poste neuf. Illisible, ou version inconnue : aucun compte servi,
 * jamais de repli sur `admin` et fichier jamais écrasé (ADR-0054 § 6).
 */
function parseFile(dir: string): Parsed {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8'));
  } catch (e) {
    const absent = (e as NodeJS.ErrnoException).code === 'ENOENT';
    if (!absent) warnUnreadable();
    return { state: absent ? 'absent' : 'unreadable', accounts: [], roles: [], dropped: 0 };
  }
  let list: unknown[];
  let roles: CustomRole[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (
    raw &&
    typeof raw === 'object' &&
    (raw as { version?: unknown }).version === FILE_VERSION &&
    Array.isArray((raw as { accounts?: unknown }).accounts)
  ) {
    list = (raw as { accounts: unknown[] }).accounts;
    const r = (raw as { roles?: unknown }).roles;
    roles = Array.isArray(r) ? r.filter(isCustomRole) : [];
  } else {
    warnUnreadable();
    return { state: 'unreadable', accounts: [], roles: [], dropped: 0 };
  }
  const accounts = list.map(normalize).filter((a): a is StoredAccount => a !== null);
  const dropped = list.length - accounts.length;
  if (dropped > 0) {
    logger.warn(
      LogCategory.SYSTEM,
      `[Comptes] ${dropped} compte(s) illisible(s) écarté(s) de station-accounts.json : aucun droit servi`
    );
  }
  return { state: list.length === 0 ? 'empty' : 'present', accounts, roles, dropped };
}

/** Compte tel que consigné dans le fichier v2 : sans les champs dérivés */
function toDisk(account: StoredAccount): Record<string, unknown> {
  return {
    id: account.id,
    login: account.login,
    roleIds: account.roleIds,
    scopes: account.scopes,
    directGrants: account.directGrants,
    passwordHash: account.passwordHash,
    ...(account.mustChangePassword ? { mustChangePassword: true } : {}),
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

/** Copie créée une seule fois : création exclusive (`wx`), sans test d'existence préalable. */
function writeOnce(file: string, content: string): void {
  try {
    fs.writeFileSync(file, content, { mode: 0o600, flag: 'wx' });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
  }
}

/**
 * Écriture atomique (fichier temporaire puis renommage), lisible du seul utilisateur. Un fichier
 * v1 est d'abord copié tel quel (`station-accounts.v1.json`) : première écriture = migration.
 */
function writeFile(dir: string, accounts: StoredAccount[], roles: CustomRole[]): void {
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, FILE);
  const backup = path.join(dir, 'station-accounts.v1.json');
  try {
    const current = fs.readFileSync(target, 'utf8');
    if (Array.isArray(JSON.parse(current))) writeOnce(backup, current);
    // Comptes illisibles écartés : le fichier d'origine est gardé avant qu'ils ne disparaissent
    const purged = path.join(dir, 'station-accounts.avant-purge.json');
    if (parseFile(dir).dropped > 0) writeOnce(purged, current);
  } catch {
    // fichier absent : rien à sauvegarder
  }
  const tmp = `${target}.${process.pid}.tmp`;
  const body = { version: FILE_VERSION, accounts: accounts.map(toDisk), roles };
  fs.writeFileSync(tmp, JSON.stringify(body, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, target);
}

function checkPassword(password: string): void {
  if (!password) throw new CommandError('weak_password', 'Mot de passe requis');
  try {
    assertPasswordStrength(password);
  } catch (e) {
    throw new CommandError('weak_password', (e as Error).message);
  }
}

export function createStationAccounts(
  userDataDir: () => string,
  now: () => number = Date.now,
  options: {
    /** Poste en `--server` (ADR-0060) : seul cas où le compte `admin` est utilisable */
    serverMode?: boolean;
    /** Journal de sécurité (ADR-0054 § 8) : compte initial et son mot de passe, hors contrat */
    audit?: (entry: AuditEntry) => void;
  } = {}
): StationAccounts {
  const sessions = new Map<string, Session>();
  // Compte admin : lu et gardé dans le fichier, mais utilisable seulement en --server
  const visible = (list: StoredAccount[]) =>
    options.serverMode ? list : list.filter(a => !hasSystemRole(a, 'admin'));
  const listeners = new Set<(accountId: string) => void>();
  // Lu une fois puis tenu en mémoire : chaque appel de /api relit le compte (rôle, épreuves)
  let cache: Parsed | null = null;
  const parsed = () => (cache ??= parseFile(userDataDir()));
  const load = () => parsed().accounts;
  const save = (accounts: StoredAccount[]) => {
    // Fichier illisible ou d'une version inconnue : jamais écrasé (ADR-0054 § 6)
    if (parseFile(userDataDir()).state === 'unreadable') {
      throw new CommandError('write_failed', 'Fichier des comptes illisible : écriture refusée');
    }
    writeFile(userDataDir(), accounts, parsed().roles);
    cache = { state: 'present', accounts, roles: parsed().roles, dropped: 0 };
  };
  /** Compte sans son mot de passe, avec les permissions de ses rôles personnalisés */
  const view = ({
    passwordHash: _h,
    mustChangePassword: _m,
    ...account
  }: StoredAccount): StationAccountView => {
    const custom = rolePermissions(
      accountRoleIds(account).filter(id => !isSystemRoleId(id)),
      parsed().roles
    );
    return custom.length > 0 ? { ...account, customPermissions: custom } : account;
  };

  const revoke = (accountId: string) => {
    for (const [token, s] of sessions) if (s.accountId === accountId) sessions.delete(token);
    for (const l of listeners) l(accountId);
  };

  const assertLogin = (accounts: StoredAccount[], login: string, selfId?: string) => {
    if (!isValidLogin(login)) {
      throw new CommandError(
        'invalid_input',
        'Identifiant de 2 à 40 caractères : lettres, chiffres, espace, point, tiret'
      );
    }
    const key = normalizeLogin(login);
    if (accounts.some(a => a.id !== selfId && normalizeLogin(a.login) === key)) {
      throw new CommandError('login_taken', `Identifiant « ${login.trim()} » déjà pris`);
    }
  };

  /** Rôles de la liste : système ou personnalisés existants, sans doublon */
  const assertRoleIds = (ids: readonly string[]) => {
    if (ids.length === 0 || new Set(ids).size !== ids.length) {
      throw new CommandError('invalid_input', 'Liste de rôles vide ou en double');
    }
    for (const id of ids) {
      if (!isSystemRoleId(id) && !parsed().roles.some(r => r.id === id)) {
        throw new CommandError('role_not_found', `Rôle « ${id} » introuvable`);
      }
    }
  };
  /** Le rôle `admin` vaut pour tout le poste : jamais limité à une portée (ADR-0060) */
  const assertAdminScope = (roleIds: readonly string[], scopes: readonly unknown[]) => {
    if (roleIds.includes('admin') && scopes.length > 0) {
      throw new CommandError('invalid_input', 'Le rôle admin vaut pour tout le poste');
    }
  };
  /**
   * Une portée que nulle permission des rôles n'accepte est refusée à l'écriture (ADR-0054 § 3),
   * au lieu d'être ignorée en silence à la lecture
   */
  const assertScopesUseful = (roleIds: readonly string[], scopes: readonly Scope[]) => {
    const permissions = rolePermissions(roleIds, parsed().roles);
    for (const scope of scopes) {
      if (scope.type === 'station') continue;
      if (!permissions.some(p => acceptsScope(p, scope.type))) {
        throw new CommandError(
          'permission_denied',
          'Portée refusée : aucune permission de ces rôles ne vaut sur elle'
        );
      }
    }
  };
  /** Un arbitre est limité à son arène : portée `arena` obligatoire (ADR-0029, tableau « Rôles ») */
  const assertRefereeArena = (roleIds: readonly string[], scopes: readonly Scope[]) => {
    if (roleIds.includes('referee') && !scopes.some(s => s.type === 'arena')) {
      throw new CommandError('invalid_input', 'Le rôle arbitre exige une arène (portée « arena »)');
    }
  };
  const assertScopes = (scopes: readonly unknown[]) => {
    if (!scopes.every(isScope)) throw new CommandError('invalid_input', 'Portée invalide');
  };
  /** Compte aux rôles et portées donnés, champs hérités recalculés */
  const withAccess = (
    account: StoredAccount,
    roleIds: string[],
    scopes: Scope[]
  ): StoredAccount => {
    const { arena: _arena, ...rest } = account;
    return { ...rest, roleIds, scopes, role: primaryRole(roleIds), ...legacyFields(scopes) };
  };
  const saveRoles = (roles: CustomRole[]) => {
    if (parseFile(userDataDir()).state === 'unreadable') {
      throw new CommandError('write_failed', 'Fichier des comptes illisible : écriture refusée');
    }
    writeFile(userDataDir(), load(), roles);
    cache = { state: 'present', accounts: load(), roles, dropped: 0 };
  };
  const checkRoleFields = (name: string, description: string, permissions: string[]) => {
    if (!isValidRoleName(name)) {
      throw new CommandError('invalid_input', 'Nom de rôle de 2 à 60 caractères');
    }
    if (description.length > ROLE_DESCRIPTION_MAX) {
      throw new CommandError('invalid_input', 'Description trop longue');
    }
    const clean = cleanPermissions(permissions);
    if (!clean || clean.length === 0) {
      throw new CommandError('permission_denied', 'Permission inconnue ou jamais accordable');
    }
    return clean;
  };
  const assertRoleName = (name: string, selfId?: string) => {
    const key = normalizeRoleName(name);
    if (parsed().roles.some(r => r.id !== selfId && normalizeRoleName(r.name) === key)) {
      throw new CommandError('role_name_taken', `Nom de rôle « ${name.trim()} » déjà pris`);
    }
  };

  // Dernier administrateur protégé (ADR-0096 § 3) : en --server, jamais zéro compte `admin`
  const assertAdminRemains = (before: StoredAccount[], after: StoredAccount[]) => {
    // Administrateur actif : rôle admin et `station:admin` non retiré par une attribution
    const count = (list: StoredAccount[]) =>
      list.filter(
        a =>
          hasSystemRole(a, 'admin') &&
          !(a.directGrants ?? []).some(g => g.kind === 'revoke' && g.permission === 'station:admin')
      ).length;
    if (options.serverMode && count(before) > 0 && count(after) === 0) {
      throw new CommandError(
        'last_admin_required',
        'Au moins un compte administrateur doit rester actif'
      );
    }
  };

  const find = (accounts: StoredAccount[], id: string) => {
    const account = accounts.find(a => a.id === id);
    if (!account) throw new CommandError('account_not_found', 'Compte introuvable');
    return account;
  };

  const authenticateAccount = async (login: unknown, password: unknown) => {
    const key = typeof login === 'string' ? normalizeLogin(login) : '';
    const account = key ? visible(load()).find(a => normalizeLogin(a.login) === key) : undefined;
    const ok = await verifyPasswordAsync(password, account?.passwordHash ?? DUMMY_HASH);
    return ok && account ? view(account) : null;
  };

  return {
    list: withHidden => (withHidden ? load() : visible(load())).map(view),
    hasAccounts: () => visible(load()).length > 0,
    get: id => {
      const account = visible(load()).find(a => a.id === id);
      return account ? view(account) : null;
    },

    create(input) {
      const accounts = load();
      if (!CREATABLE_ROLES.includes(input.role)) {
        throw new CommandError('permission_denied', `Rôle « ${input.role} » pas encore proposé`);
      }
      assertLogin(accounts, input.login);
      checkPassword(input.password);
      const at = new Date(now()).toISOString();
      const competitionIds = cleanCompetitionIds(input.competitionIds);
      const roleIds = input.roleIds ?? [input.role];
      assertRoleIds(roleIds);
      if (input.scopes) assertScopes(input.scopes);
      // Mêmes portées que celles vérifiées par l'anti-escalade du moteur : jamais perdues selon le rôle
      const scopes: Scope[] =
        input.scopes ?? competitionIds.map((cid): Scope => ({ type: 'competition', id: cid }));
      assertAdminScope(roleIds, scopes);
      assertRefereeArena(roleIds, scopes);
      assertScopesUseful(roleIds, scopes);
      const account: StoredAccount = {
        id: randomUUID(),
        login: input.login.trim(),
        role: primaryRole(roleIds),
        ...legacyFields(scopes),
        roleIds,
        scopes,
        directGrants: [],
        passwordHash: hashPassword(input.password),
        createdAt: at,
        updatedAt: at,
      };
      save([...accounts, account]);
      return view(account);
    },

    update(id, patch) {
      const accounts = load();
      const account = find(accounts, id);
      if (patch.login !== undefined) assertLogin(accounts, patch.login, id);
      if (patch.password !== undefined) checkPassword(patch.password);
      // Un mot de passe changé (ici ou au changement initial) lève la marque du compte initial
      const { mustChangePassword: _marked, ...kept } = account;
      let next: StoredAccount = {
        ...(patch.password !== undefined ? kept : account),
        ...(patch.login !== undefined ? { login: patch.login.trim() } : {}),
        ...(patch.password !== undefined ? { passwordHash: hashPassword(patch.password) } : {}),
        updatedAt: new Date(now()).toISOString(),
      };
      // Rôles et portées : la liste explicite l'emporte ; `competitionIds` (ancien champ) ne
      // remplace que les portées d'épreuve, arène, piste, phase… restent (ADR-0054 § 6)
      let roleIds: string[] = [...(account.roleIds ?? [account.role])];
      let scopes: Scope[] = [...(account.scopes ?? [])];
      if (patch.roleIds !== undefined) {
        assertRoleIds(patch.roleIds);
        roleIds = patch.roleIds;
      }
      if (patch.scopes !== undefined) {
        assertScopes(patch.scopes);
        scopes = patch.scopes;
      } else if (patch.competitionIds !== undefined) {
        scopes = [
          ...scopes.filter(s => s.type !== 'competition'),
          ...cleanCompetitionIds(patch.competitionIds).map((cid): Scope => ({
            type: 'competition',
            id: cid,
          })),
        ];
      }
      assertAdminScope(roleIds, scopes);
      if (
        !options.serverMode &&
        hasSystemRole(account, 'admin') &&
        (patch.roleIds !== undefined ||
          patch.scopes !== undefined ||
          patch.competitionIds !== undefined)
      ) {
        // Masqué hors --server : lui retirer le rôle l'exposerait au réseau avec son mot de passe
        // initial (ADR-0060)
        throw new CommandError(
          'permission_denied',
          'Le compte admin du mode --server ne se modifie qu’en --server'
        );
      }
      if (
        patch.roleIds !== undefined ||
        patch.scopes !== undefined ||
        patch.competitionIds !== undefined
      ) {
        assertRefereeArena(roleIds, scopes);
        assertScopesUseful(roleIds, scopes);
      }
      if (
        patch.roleIds !== undefined ||
        patch.scopes !== undefined ||
        patch.competitionIds !== undefined
      ) {
        next = withAccess(next, roleIds, scopes);
      }
      if (patch.cancelGrantIds?.length) {
        const ids = new Set(patch.cancelGrantIds);
        next = { ...next, directGrants: (next.directGrants ?? []).filter(g => !ids.has(g.id)) };
      }
      const updated = accounts.map(a => (a.id === id ? next : a));
      assertAdminRemains(accounts, updated);
      save(updated);
      if (patch.password !== undefined) revoke(id);
      return view(next);
    },

    remove(id) {
      const accounts = load();
      find(accounts, id);
      const remaining = accounts.filter(a => a.id !== id);
      assertAdminRemains(accounts, remaining);
      save(remaining);
      revoke(id);
    },

    roles: () => parsed().roles.map(r => ({ ...r })),

    createRole(input) {
      const description = (input.description ?? '').trim();
      const permissions = checkRoleFields(input.name, description, input.permissions);
      if (parsed().roles.length >= MAX_CUSTOM_ROLES) {
        throw new CommandError('invalid_input', 'Trop de rôles personnalisés');
      }
      assertRoleName(input.name);
      const at = new Date(now()).toISOString();
      const role: CustomRole = {
        id: randomUUID(),
        name: input.name.trim().normalize('NFC'),
        description,
        permissions,
        createdAt: at,
        updatedAt: at,
      };
      saveRoles([...parsed().roles, role]);
      return { ...role };
    },

    updateRole(id, patch) {
      const roles = parsed().roles;
      const role = roles.find(r => r.id === id);
      if (!role) throw new CommandError('role_not_found', 'Rôle introuvable');
      const name = patch.name ?? role.name;
      const description = (patch.description ?? role.description).trim();
      const permissions = checkRoleFields(name, description, patch.permissions ?? role.permissions);
      assertRoleName(name, id);
      const next: CustomRole = {
        ...role,
        name: name.trim().normalize('NFC'),
        description,
        permissions,
        updatedAt: new Date(now()).toISOString(),
      };
      saveRoles(roles.map(r => (r.id === id ? next : r)));
      return { ...next };
    },

    deleteRole(id) {
      const roles = parsed().roles;
      if (!roles.some(r => r.id === id))
        throw new CommandError('role_not_found', 'Rôle introuvable');
      if (load().some(a => (a.roleIds ?? []).includes(id))) {
        throw new CommandError('role_in_use', 'Rôle encore porté par au moins un compte');
      }
      saveRoles(roles.filter(r => r.id !== id));
    },

    addGrant(accountId, input, by) {
      const accounts = load();
      const account = find(accounts, accountId);
      if (!isScope(input.scope)) throw new CommandError('invalid_input', 'Portée invalide');
      const known = Object.prototype.hasOwnProperty.call(PERMISSIONS, input.permission);
      if (!known || (input.kind === 'grant' && !isGrantablePermission(input.permission))) {
        throw new CommandError('permission_denied', 'Permission inconnue ou jamais accordable');
      }
      // Une permission n'est accordée que sur les types de portée du catalogue (ADR-0054 § 3)
      if (!acceptsScope(input.permission as never, input.scope.type)) {
        throw new CommandError('permission_denied', 'Portée refusée par cette permission');
      }
      // Un retrait sur une arme n'a de sens que pour un compte limité à des armes (ADR-0054 § 3)
      if (
        input.kind === 'revoke' &&
        input.scope.type === 'weapon' &&
        !(account.scopes ?? []).some(s => s.type === 'weapon')
      ) {
        throw new CommandError(
          'invalid_input',
          'Retrait d’arme : le compte n’est pas limité à des armes'
        );
      }
      const kept = (account.directGrants ?? []).filter(
        g =>
          !(
            g.permission === input.permission &&
            g.scope.type === input.scope.type &&
            (g.scope.type === 'station' || g.scope.id === (input.scope as { id: string }).id)
          )
      );
      if (kept.length >= MAX_DIRECT_GRANTS) {
        throw new CommandError('invalid_input', 'Trop d’attributions sur ce compte');
      }
      const grant: DirectGrant = {
        id: randomUUID(),
        kind: input.kind,
        permission: input.permission as DirectGrant['permission'],
        scope: input.scope,
        at: new Date(now()).toISOString(),
        by,
      };
      const next: StoredAccount = {
        ...account,
        directGrants: [...kept, grant],
        updatedAt: grant.at,
      };
      const updated = accounts.map(a => (a.id === accountId ? next : a));
      assertAdminRemains(accounts, updated);
      save(updated);
      return view(next);
    },

    authenticate: authenticateAccount,

    openSession(accountId) {
      while (sessions.size >= MAX_SESSIONS) {
        const oldest = sessions.keys().next().value;
        if (oldest === undefined) break;
        sessions.delete(oldest);
      }
      const token = randomBytes(32).toString('hex');
      const session = {
        accountId,
        sessionId: randomBytes(4).toString('hex'),
        expiresAt: now() + TOKEN_TTL_MS,
      };
      sessions.set(token, session);
      return { token, sessionId: session.sessionId, expiresAt: session.expiresAt };
    },

    resolveSession(token) {
      if (typeof token !== 'string' || !token) return null;
      const session = sessions.get(token);
      if (!session) return null;
      if (now() >= session.expiresAt) {
        sessions.delete(token);
        return null;
      }
      const account = visible(load()).find(a => a.id === session.accountId);
      if (!account) {
        sessions.delete(token);
        return null;
      }
      return { account: view(account), sessionId: session.sessionId };
    },

    onRevoked(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    ensureInitialAccount() {
      const state = parseFile(userDataDir()).state;
      if (state !== 'absent' && state !== 'empty') return;
      const at = new Date(now()).toISOString();
      const initialId = randomUUID();
      save([
        {
          id: initialId,
          login: INITIAL_LOGIN,
          role: 'admin',
          competitionIds: [],
          roleIds: ['admin'],
          scopes: [],
          directGrants: [],
          // Seule exception à assertPasswordStrength : compte initial connu, changé à la connexion
          passwordHash: hashPassword(INITIAL_PASSWORD),
          mustChangePassword: true,
          createdAt: at,
          updatedAt: at,
        },
      ]);
      options.audit?.({
        at,
        account: 'anonymous',
        session: 'local',
        command: 'createInitialAccount',
        permission: 'station:manage_accounts',
        scope: `account:${initialId}`,
        decision: 'changed',
      });
    },

    setAdminPassword(password, mode) {
      const { state, accounts } = parseFile(userDataDir());
      if (state === 'unreadable') return 'refused';
      const at = new Date(now()).toISOString();
      if (state === 'absent' || state === 'empty') {
        const id = randomUUID();
        save([
          {
            id,
            login: INITIAL_LOGIN,
            role: 'admin',
            competitionIds: [],
            roleIds: ['admin'],
            scopes: [],
            directGrants: [],
            passwordHash: hashPassword(password),
            mustChangePassword: true,
            createdAt: at,
            updatedAt: at,
          },
        ]);
        options.audit?.({
          at,
          account: 'anonymous',
          session: 'local',
          command: 'createInitialAccount',
          permission: 'station:manage_accounts',
          scope: `account:${id}`,
          decision: 'changed',
        });
        return 'created';
      }
      if (mode === 'init') return 'unchanged';
      const admin = accounts.find(a => a.login === INITIAL_LOGIN && hasSystemRole(a, 'admin'));
      // Un autre compte existe sans admin : admin n'est pas recréé (docs/adr/0060, ADR-0075 § 6)
      if (!admin) return 'refused';
      const next: StoredAccount = {
        ...admin,
        passwordHash: hashPassword(password),
        mustChangePassword: true,
        updatedAt: at,
      };
      save(accounts.map(a => (a.id === next.id ? next : a)));
      revoke(next.id);
      options.audit?.({
        at,
        account: 'anonymous',
        session: 'local',
        command: 'resetAdminPassword',
        permission: 'station:manage_accounts',
        scope: `account:${next.id}`,
        decision: 'changed',
      });
      return 'reset';
    },

    requiresPasswordChange(accountId) {
      return load().some(a => a.id === accountId && a.mustChangePassword === true);
    },

    initialPasswordPending() {
      return load().some(a => a.mustChangePassword === true);
    },

    async changeInitialPassword(login, password, newPassword) {
      if (!options.serverMode) return null;
      const account = await authenticateAccount(login, password);
      const stored = account ? load().find(a => a.id === account.id) : undefined;
      if (!account || !stored?.mustChangePassword) return null;
      if (typeof newPassword !== 'string' || newPassword === INITIAL_PASSWORD) {
        throw new CommandError(
          'weak_password',
          'Mot de passe refusé : il doit être robuste et différent de « admin »'
        );
      }
      checkPassword(newPassword);
      const accounts = load();
      const { mustChangePassword: _marked, ...kept } = stored;
      const next: StoredAccount = {
        ...kept,
        passwordHash: hashPassword(newPassword),
        updatedAt: new Date(now()).toISOString(),
      };
      save(accounts.map(a => (a.id === next.id ? next : a)));
      revoke(next.id);
      options.audit?.({
        at: next.updatedAt,
        account: next.id,
        session: 'local',
        command: 'changeInitialPassword',
        permission: 'station:manage_accounts',
        scope: `account:${next.id}`,
        decision: 'changed',
      });
      return view(next);
    },
  };
}

/** Comptes du poste, enregistrés par le port du poste (main.ts) ; absents : tests, outils */
let registered: StationAccounts | null = null;

export function registerStationAccounts(accounts: StationAccounts | null): void {
  registered = accounts;
}

export function stationAccounts(): StationAccounts | null {
  return registered;
}
