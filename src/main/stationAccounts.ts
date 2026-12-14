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
import { CommandError } from './engine/commands/context';
import {
  cleanCompetitionIds,
  CREATABLE_ROLES,
  isValidLogin,
  normalizeLogin,
  type StationAccountView,
} from '../shared/domain/stations/accounts';
import type { StationRole } from '../shared/domain/stations/roles';

const FILE = 'station-accounts.json';
/** Compte initial du mode --server (ADR-0060) : identifiant et mot de passe par défaut */
export const INITIAL_LOGIN = 'admin';
const INITIAL_PASSWORD = 'admin';
/** Rôles lisibles dans le fichier : ceux créables, plus le compte initial `admin` */
const STORED_ROLES: readonly StationRole[] = [...CREATABLE_ROLES, 'admin'];
/** Sessions ouvertes au plus, tous comptes confondus (borne mémoire) */
const MAX_SESSIONS = 200;
/** Haché d'un mot de passe inconnu : même coût de calcul pour un identifiant inexistant */
const DUMMY_HASH = hashPassword(randomBytes(16).toString('hex'));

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
}

export interface AccountPatch {
  login?: string;
  /** Nouveau mot de passe : ferme les sessions du compte */
  password?: string;
  competitionIds?: string[];
}

export interface StationSession {
  token: string;
  sessionId: string;
  expiresAt: number;
}

export interface StationAccounts {
  list(): StationAccountView[];
  /** Mode multi-poste actif : au moins un compte */
  hasAccounts(): boolean;
  get(id: string): StationAccountView | null;
  create(input: AccountInput): StationAccountView;
  update(id: string, patch: AccountPatch): StationAccountView;
  remove(id: string): void;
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

const view = ({
  passwordHash: _h,
  mustChangePassword: _m,
  ...account
}: StoredAccount): StationAccountView => account;

function readFile(dir: string): StoredAccount[] {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8')) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (a): a is StoredAccount =>
        !!a &&
        typeof a === 'object' &&
        typeof (a as StoredAccount).id === 'string' &&
        typeof (a as StoredAccount).login === 'string' &&
        typeof (a as StoredAccount).passwordHash === 'string' &&
        STORED_ROLES.includes((a as StoredAccount).role)
    );
  } catch {
    return [];
  }
}

/**
 * État brut du fichier, sans filtrage des comptes : le compte initial n'est créé que sur un
 * fichier absent ou égal à [] (ADR-0060). Un fichier illisible ou non tableau n'est jamais écrasé.
 */
function fileState(dir: string): 'absent' | 'empty' | 'present' | 'unreadable' {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8')) as unknown;
    if (!Array.isArray(raw)) return 'unreadable';
    return raw.length === 0 ? 'empty' : 'present';
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'absent' : 'unreadable';
  }
}

/** Écriture atomique (fichier temporaire puis renommage), lisible du seul utilisateur */
function writeFile(dir: string, accounts: StoredAccount[]): void {
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, FILE);
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(accounts, null, 2), { mode: 0o600 });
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
  } = {}
): StationAccounts {
  const sessions = new Map<string, Session>();
  // Compte admin : lu et gardé dans le fichier, mais utilisable seulement en --server
  const visible = (list: StoredAccount[]) =>
    options.serverMode ? list : list.filter(a => a.role !== 'admin');
  const listeners = new Set<(accountId: string) => void>();
  // Lu une fois puis tenu en mémoire : chaque appel de /api relit le compte (rôle, épreuves)
  let cache: StoredAccount[] | null = null;
  const load = () => (cache ??= readFile(userDataDir()));
  const save = (accounts: StoredAccount[]) => {
    writeFile(userDataDir(), accounts);
    cache = accounts;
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
    list: () => visible(load()).map(view),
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
      const account: StoredAccount = {
        id: randomUUID(),
        login: input.login.trim(),
        role: input.role,
        competitionIds: cleanCompetitionIds(input.competitionIds),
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
      const next: StoredAccount = {
        ...(patch.password !== undefined ? kept : account),
        ...(patch.login !== undefined ? { login: patch.login.trim() } : {}),
        ...(patch.competitionIds !== undefined
          ? { competitionIds: cleanCompetitionIds(patch.competitionIds) }
          : {}),
        ...(patch.password !== undefined ? { passwordHash: hashPassword(patch.password) } : {}),
        updatedAt: new Date(now()).toISOString(),
      };
      save(accounts.map(a => (a.id === id ? next : a)));
      if (patch.password !== undefined) revoke(id);
      return view(next);
    },

    remove(id) {
      const accounts = load();
      find(accounts, id);
      save(accounts.filter(a => a.id !== id));
      revoke(id);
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
      const state = fileState(userDataDir());
      if (state !== 'absent' && state !== 'empty') return;
      const at = new Date(now()).toISOString();
      save([
        {
          id: randomUUID(),
          login: INITIAL_LOGIN,
          role: 'admin',
          competitionIds: [],
          // Seule exception à assertPasswordStrength : compte initial connu, changé à la connexion
          passwordHash: hashPassword(INITIAL_PASSWORD),
          mustChangePassword: true,
          createdAt: at,
          updatedAt: at,
        },
      ]);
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
