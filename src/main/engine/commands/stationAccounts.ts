/**
 * BPM - Escrime - Mode Client-Serveur (#1982, docs/adr/0029)
 * getStationServerStatus, updateStationServerSettings (port `ctx.station.server`) ;
 * listStationAccounts, createStationAccount, updateStationAccount, deleteStationAccount (port
 * `ctx.station.accounts`) : fonctions du poste (docs/adr/0022). Pas de journal ; le mot de passe
 * n'est ni renvoyé ni logué.
 * Licensed under GPL-3.0
 */
import type { z } from 'zod';
import type { stationAccountOperations } from '../../../shared/api/contractStationAccounts';
import { CommandError, type CommandContext } from './context';
import { portOf } from './stationSupport';
import { logger, LogCategory } from '../../../shared/services/logger';
import { PERMISSIONS } from '../../../shared/domain/stations/permissions';
import {
  canAssign,
  canDefineRole,
  canGrantStrict,
  canManageAccount,
  rolesManageLeases,
  cleanPermissions,
  effectiveAccountV2,
  isGrantablePermission,
  rolePermissions,
} from '../../../shared/domain/stations/accountsV2';
import type { Scope } from '../../../shared/domain/stations/permissions';
import { CREATABLE_ROLES, type StationAccountView } from '../../../shared/domain/stations/accounts';
import {
  SYSTEM_ROLE_PERMISSIONS,
  type EffectiveAccount,
} from '../../../shared/domain/stations/roles';

type Ops = typeof stationAccountOperations;
type Handler<N extends keyof Ops> = (
  ctx: CommandContext,
  input: z.output<Ops[N]['input']>
) => z.output<Ops[N]['output']> | Promise<z.output<Ops[N]['output']>>;

function accountsOf(ctx: CommandContext) {
  const accounts = portOf(ctx).accounts;
  if (!accounts) throw new CommandError('unavailable', 'Comptes du poste indisponibles');
  return accounts;
}

function serverOf(ctx: CommandContext) {
  const server = portOf(ctx).server;
  if (!server) throw new CommandError('unavailable', 'Mode Client-Serveur indisponible');
  return server;
}

const getStationServerStatus: Handler<'getStationServerStatus'> = ctx => serverOf(ctx).status();

const updateStationServerSettings: Handler<'updateStationServerSettings'> = (ctx, patch) =>
  serverOf(ctx).update(patch);

/** Compte rendu par le contrat : tableaux modifiables (sortie zod), jamais le mot de passe */
const out = (a: StationAccountView) => ({
  id: a.id,
  login: a.login,
  role: a.role,
  competitionIds: [...a.competitionIds],
  ...(a.arena === undefined ? {} : { arena: a.arena }),
  ...(a.roleIds ? { roleIds: [...a.roleIds] } : {}),
  ...(a.scopes ? { scopes: [...a.scopes] } : {}),
  ...(a.directGrants ? { directGrants: a.directGrants.map(g => ({ ...g })) } : {}),
  ...(a.customPermissions ? { customPermissions: [...a.customPermissions] } : {}),
  createdAt: a.createdAt,
  updatedAt: a.updatedAt,
});

const listStationAccounts: Handler<'listStationAccounts'> = ctx => ({
  // Poste local (fenêtre) : voit aussi le compte `admin` du mode --server, que le réseau ne voit pas
  accounts: accountsOf(ctx)
    .list(managerOf(ctx) === null)
    .map(out),
});

/**
 * Compte qui agit, droits effectifs (ADR-0054 § 2) : le poste local (fenêtre, sans compte) n'a
 * pas de limite ; un compte du réseau est relu, introuvable = refus.
 */
function managerOf(ctx: CommandContext): EffectiveAccount | null {
  if (ctx.actor?.source !== 'station' || !ctx.actor.author) return null;
  const account = accountsOf(ctx).get(ctx.actor.author.split('@')[0]);
  if (!account) throw new CommandError('permission_denied', 'Compte appelant introuvable');
  return effectiveAccountV2(account);
}

/**
 * Refus de l'anti-escalade : `permission_denied` si l'appelant n'a la permission sur aucune
 * portée (absente, retirée, jamais accordable) ; `scope_denied` si elle est détenue ailleurs
 * (ADR-0054 § 5).
 */
/** Portée pour le journal : identifiants seulement, `station` si aucune */
function scopeLabel(scope: Scope | undefined): string {
  return scope && scope.type !== 'station' ? `${scope.type}:${scope.id ?? ''}` : 'station';
}

function escalation(
  manager: EffectiveAccount,
  permissions: readonly string[],
  scopes: readonly Scope[] = []
): CommandError {
  const isAbsent = (p: string) =>
    !isGrantablePermission(p) ||
    manager.withdrawals.some(w => w.permission === p) ||
    !manager.grants.some(g => g.permission === p);
  const absent = permissions.some(isAbsent);
  const err = new CommandError(
    absent ? 'permission_denied' : 'scope_denied',
    'Droits supérieurs aux vôtres : attribution refusée'
  );
  // Journal de sécurité : permission et portée demandées (ADR-0054 § 8)
  const first = scopes[0];
  Object.assign(err, {
    audit: {
      permission: permissions.find(isAbsent) ?? permissions[0] ?? 'station:manage_accounts',
      scope: scopeLabel(first),
    },
  });
  return err;
}

/** Rôles et portées visés : permissions incluses dans celles de l'appelant, portées comprises */
function assertAssignable(
  ctx: CommandContext,
  manager: EffectiveAccount | null,
  roleIds: readonly string[],
  scopes: readonly Scope[]
) {
  if (!manager) return;
  // Gérer les baux : ni attribuable par qui ne les gère pas lui-même
  if (rolesManageLeases(roleIds) && !manager.managesLeases) {
    throw Object.assign(
      new CommandError('permission_denied', 'Droits supérieurs aux vôtres : attribution refusée'),
      { audit: { permission: 'station:manage_accounts', scope: scopeLabel(scopes[0]) } }
    );
  }
  const permissions = rolePermissions(roleIds, accountsOf(ctx).roles());
  if (!canAssign(manager, permissions, scopes)) throw escalation(manager, permissions, scopes);
}

/** Compte cible : l'appelant ne gère qu'un compte dont les permissions sont incluses dans les siennes */
function assertManageable(ctx: CommandContext, manager: EffectiveAccount | null, id: string) {
  if (!manager) return;
  const target = accountsOf(ctx).get(id);
  // Compte masqué (admin hors --server) ou absent : jamais gérable par un compte du réseau
  if (!target) throw new CommandError('account_not_found', 'Compte introuvable');
  const effective = effectiveAccountV2(target);
  if (!canManageAccount(manager, effective)) {
    throw escalation(
      manager,
      effective.grants.map(g => g.permission)
    );
  }
}

/** Changement de comptes, rôles ou attributions consigné au journal de sécurité (ADR-0054 § 8) */
function audited<T>(
  ctx: CommandContext,
  command: string,
  scope: string,
  result: T,
  permission = 'station:manage_accounts'
): T {
  const [account = 'anonymous', session = 'local'] = (ctx.actor?.author ?? '').split('@');
  ctx.station?.audit?.record({
    at: new Date().toISOString(),
    account: account || 'anonymous',
    session: session || 'local',
    command,
    permission,
    scope,
    decision: 'changed',
  });
  return result;
}

const createStationAccount: Handler<'createStationAccount'> = (ctx, input) => {
  const roleIds = input.roleIds ?? [input.role];
  const scopes =
    input.scopes ?? (input.competitionIds ?? []).map(id => ({ type: 'competition' as const, id }));
  assertAssignable(ctx, managerOf(ctx), roleIds, scopes);
  const created = accountsOf(ctx).create(input);
  return audited(ctx, 'createStationAccount', `account:${created.id}`, out(created));
};

const updateStationAccount: Handler<'updateStationAccount'> = (ctx, { accountId, ...patch }) => {
  const manager = managerOf(ctx);
  const accounts = accountsOf(ctx);
  assertManageable(ctx, manager, accountId);
  const current = accounts.get(accountId);
  if (current && (patch.roleIds || patch.scopes || patch.competitionIds)) {
    const roleIds = patch.roleIds ?? current.roleIds ?? [current.role];
    // Mêmes portées que celles que l'écriture produira : seules celles d'épreuve sont remplacées
    const kept = current.scopes ?? [];
    const scopes: readonly Scope[] =
      patch.scopes ??
      (patch.competitionIds
        ? [
            ...kept.filter(s => s.type !== 'competition'),
            ...patch.competitionIds.map(id => ({ type: 'competition' as const, id })),
          ]
        : kept);
    assertAssignable(ctx, manager, roleIds, scopes);
  }
  return audited(
    ctx,
    'updateStationAccount',
    `account:${accountId}`,
    out(accounts.update(accountId, patch))
  );
};

const deleteStationAccount: Handler<'deleteStationAccount'> = (ctx, { accountId }) => {
  assertManageable(ctx, managerOf(ctx), accountId);
  accountsOf(ctx).remove(accountId);
  return audited(ctx, 'deleteStationAccount', `account:${accountId}`, { deleted: true as const });
};

const listRoles: Handler<'listRoles'> = ctx => ({
  roles: accountsOf(ctx).roles(),
  systemRoles: CREATABLE_ROLES.map(id => ({
    id,
    permissions: [...SYSTEM_ROLE_PERMISSIONS[id]],
  })),
});

const FALLBACK_DEFAULT_ROLE = 'assistant';

/** Un rôle par défaut valide : système hors admin, ou personnalisé sans droit du poste */
function defaultRoleProblem(ctx: CommandContext, roleId: string): CommandError | null {
  const system = CREATABLE_ROLES.find(id => id === roleId);
  if (system === 'admin') {
    return new CommandError(
      'permission_denied',
      'Le rôle admin ne peut pas être le rôle par défaut'
    );
  }
  if (system) return null;
  const custom = accountsOf(ctx)
    .roles()
    .find(r => r.id === roleId);
  if (!custom) return new CommandError('role_not_found', 'Rôle introuvable');
  if (custom.permissions.some(p => p.startsWith('station:') || p.startsWith('remote:'))) {
    return new CommandError(
      'permission_denied',
      'Un rôle donnant des droits du poste ne peut pas être le rôle par défaut'
    );
  }
  return null;
}

/** Relu à chaque appel : un rôle supprimé ou devenu trop puissant retombe sur `assistant` */
const getDefaultAccountRole: Handler<'getDefaultAccountRole'> = ctx => {
  const roleId = ctx.db.settings.getSetting('defaultAccountRole');
  return { roleId: defaultRoleProblem(ctx, roleId) ? FALLBACK_DEFAULT_ROLE : roleId };
};

/** Rôle par défaut des nouveaux comptes (ADR-0096 § 2) : jamais admin, jamais de droit du poste */
const setDefaultAccountRole: Handler<'setDefaultAccountRole'> = (ctx, { roleId }) => {
  const problem = defaultRoleProblem(ctx, roleId);
  if (problem) throw problem;
  ctx.db.settings.updateSettings({ defaultAccountRole: roleId });
  logger.info(LogCategory.SYSTEM, `Rôle par défaut des nouveaux comptes : ${roleId}`);
  return { roleId };
};

const createRole: Handler<'createRole'> = (ctx, input) => {
  const manager = managerOf(ctx);
  const clean = cleanPermissions(input.permissions);
  if (clean && manager && !canDefineRole(manager, clean)) throw escalation(manager, clean);
  const role = accountsOf(ctx).createRole(input);
  return audited(ctx, 'createRole', `role:${role.id}`, role);
};

const updateRole: Handler<'updateRole'> = (ctx, { roleId, ...patch }) => {
  const manager = managerOf(ctx);
  const role = accountsOf(ctx)
    .roles()
    .find(r => r.id === roleId);
  if (manager && role && !canDefineRole(manager, role.permissions))
    throw escalation(manager, role.permissions);
  const clean = patch.permissions ? cleanPermissions(patch.permissions) : [];
  if (clean && manager && !canDefineRole(manager, clean)) throw escalation(manager, clean);
  // Les comptes qui portent déjà le rôle reçoivent les nouvelles permissions sur leurs portées
  if (manager && patch.permissions && clean) {
    for (const a of accountsOf(ctx).list()) {
      if (!(a.roleIds ?? []).includes(roleId)) continue;
      const others = (a.roleIds ?? []).filter(id => id !== roleId);
      const permissions = [...rolePermissions(others, accountsOf(ctx).roles()), ...clean];
      if (!canAssign(manager, permissions, a.scopes ?? []))
        throw escalation(manager, permissions, a.scopes ?? []);
    }
  }
  return audited(ctx, 'updateRole', `role:${roleId}`, accountsOf(ctx).updateRole(roleId, patch));
};

const deleteRole: Handler<'deleteRole'> = (ctx, { roleId }) => {
  const manager = managerOf(ctx);
  const role = accountsOf(ctx)
    .roles()
    .find(r => r.id === roleId);
  if (manager && role && !canDefineRole(manager, role.permissions))
    throw escalation(manager, role.permissions);
  accountsOf(ctx).deleteRole(roleId);
  return audited(ctx, 'deleteRole', `role:${roleId}`, { deleted: true as const });
};

const listStationAudit: Handler<'listStationAudit'> = (ctx, { limit }) => {
  const audit = ctx.station?.audit;
  if (!audit) throw new CommandError('unavailable', 'Journal de sécurité indisponible');
  return { entries: audit.list(limit) };
};

const listPermissions: Handler<'listPermissions'> = () => ({
  permissions: Object.entries(PERMISSIONS).map(([id, p]) => ({
    id,
    risk: p.risk,
    scopes: [...p.scopes],
    grantable: isGrantablePermission(id),
  })),
});

/** Attribution directe : l'appelant détient la permission sur la portée (retrait : cible gérable) */
function direct(
  kind: 'grant' | 'revoke'
): (
  ctx: CommandContext,
  input: { accountId: string; permission: string; scope: Scope }
) => ReturnType<typeof out> {
  return (ctx, { accountId, permission, scope }) => {
    const manager = managerOf(ctx);
    assertManageable(ctx, manager, accountId);
    if (
      kind === 'grant' &&
      manager &&
      !(isGrantablePermission(permission) && canGrantStrict(manager, { permission, scope }))
    ) {
      throw escalation(manager, [permission], [scope]);
    }
    const by = ctx.actor?.author?.split('@')[0] ?? 'station';
    const result = accountsOf(ctx).addGrant(accountId, { kind, permission, scope }, by);
    return audited(
      ctx,
      kind === 'grant' ? 'grantStationAccount' : 'revokeStationAccount',
      scopeLabel(scope),
      out(result),
      permission
    );
  };
}

/** Refus d'accès levés ici (anti-escalade, appelant inconnu) : une ligne au journal (ADR-0054 § 8) */
function refusalsAudited<A extends unknown[], R>(
  command: string,
  fn: (ctx: CommandContext, ...args: A) => R
): (ctx: CommandContext, ...args: A) => R {
  return (ctx, ...args) => {
    try {
      return fn(ctx, ...args);
    } catch (e) {
      if (
        e instanceof CommandError &&
        (e.code === 'permission_denied' || e.code === 'scope_denied')
      ) {
        const [account = 'anonymous', session = 'local'] = (ctx.actor?.author ?? '').split('@');
        const detail = (e as { audit?: { permission: string; scope: string } }).audit;
        ctx.station?.audit?.record({
          at: new Date().toISOString(),
          account: account || 'anonymous',
          session: session || 'local',
          command,
          permission: detail?.permission ?? 'station:manage_accounts',
          scope: detail?.scope ?? 'station',
          decision: e.code,
        });
      }
      throw e;
    }
  };
}

export const stationAccountHandlers = {
  getStationServerStatus,
  updateStationServerSettings,
  listStationAccounts,
  createStationAccount: refusalsAudited('createStationAccount', createStationAccount),
  updateStationAccount: refusalsAudited('updateStationAccount', updateStationAccount),
  deleteStationAccount: refusalsAudited('deleteStationAccount', deleteStationAccount),
  listRoles,
  getDefaultAccountRole,
  setDefaultAccountRole: refusalsAudited('setDefaultAccountRole', setDefaultAccountRole),
  createRole: refusalsAudited('createRole', createRole),
  updateRole: refusalsAudited('updateRole', updateRole),
  deleteRole: refusalsAudited('deleteRole', deleteRole),
  listPermissions,
  listStationAudit,
  grantStationAccount: refusalsAudited('grantStationAccount', direct('grant')),
  revokeStationAccount: refusalsAudited('revokeStationAccount', direct('revoke')),
};
