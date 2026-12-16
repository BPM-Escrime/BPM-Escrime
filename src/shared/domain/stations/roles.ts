/**
 * BPM - Escrime - Rôles et droits du multi-poste (#1982, docs/adr/0029)
 * Matrice rôle → droits, portée du compte (épreuves désignées, arène), bail exigé pour
 * l'orchestration. Règle pure, vérifiée par le moteur dans l'adaptateur, jamais par l'écran.
 * Licensed under GPL-3.0
 */
import { holdsLease, type CompetitionLease } from './lease';
import {
  acceptsScope,
  PERMISSION_IDS,
  permissionRisk,
  scopeCovers,
  scopeWithin,
  type PermissionRequirement,
  type PermissionId,
  type Scope,
  type ScopeTarget,
} from './permissions';

/**
 * Droits d'une opération du contrat (type `Permission` du contrat). `checkin:write` et
 * `structure:write` découpent `fencers:write` et `score:write` (docs/adr/0029).
 */
export type AccessRight =
  | 'competition:read'
  | 'competition:write'
  | 'fencers:write'
  | 'checkin:write'
  | 'structure:write'
  | 'score:write'
  | 'cards:read'
  | 'referees:write'
  | 'club:read'
  | 'club:write'
  | 'station:admin'
  | 'remote:admin';

export const ALL_ACCESS_RIGHTS: readonly AccessRight[] = [
  'competition:read',
  'competition:write',
  'fencers:write',
  'checkin:write',
  'structure:write',
  'score:write',
  'cards:read',
  'referees:write',
  'club:read',
  'club:write',
  'station:admin',
  'remote:admin',
];

export type StationRole =
  | 'admin'
  | 'dayDirector'
  | 'competitionDirector'
  | 'assistant'
  | 'checkIn'
  | 'clubManager'
  | 'referee'
  | 'public';

const READ: readonly AccessRight[] = ['competition:read', 'cards:read'];

/**
 * Fonctions du poste (docs/adr/0022) : hors transaction du journal, jamais journalisées. Seule
 * liste : le contrat la reprend (STATION_PERMISSIONS). Jamais servies sur le réseau, sauf `club:*`
 * au compte qui le détient (ADR-0054 § 1, amendée le 2026-12-15).
 */
export const STATION_RIGHTS: ReadonlySet<AccessRight> = new Set<AccessRight>([
  'club:read',
  'club:write',
  'station:admin',
  'remote:admin',
]);

/**
 * Permissions du catalogue (ADR-0054 § 1) accordées par chaque rôle système. Non modifiables.
 * `score:correct_finished` : seulement admin et DT général (ADR-0054 § 1, réponse 7).
 */
const READ_PERMISSIONS: readonly PermissionId[] = ['competition:read', 'cards:read'];
const SCORE_PERMISSIONS: readonly PermissionId[] = [
  'score:write_pool',
  'score:write_tableau',
  'score:write_team',
  'score:write_sabre_laser',
  'score:dry_run',
];
const DAY_PERMISSIONS: readonly PermissionId[] = [
  ...READ_PERMISSIONS,
  'competition:create',
  'competition:rename',
  'competition:delete',
  'formula:edit',
  'pools:draw',
  'pools:edit_order',
  'pools:close',
  'tableau:generate',
  'tableau:edit_seeding',
  'tableau:close_round',
  'tableau:clear',
  'ranking:adjust',
  'fencers:create',
  'fencers:update',
  'fencers:delete',
  'fencers:withdraw',
  'fencers:reinstate',
  'checkin:write',
  ...SCORE_PERMISSIONS,
  'score:correct_finished',
  'referees:write',
  'referees:assign',
];
/** Mode Club : accordé au DT général, à `admin`, au gestionnaire de club et aux rôles personnalisés (ADR-0054 § 1) */
const CLUB_PERMISSIONS: readonly PermissionId[] = ['club:read', 'club:write'];

export const SYSTEM_ROLE_PERMISSIONS: Readonly<Record<StationRole, ReadonlySet<PermissionId>>> = {
  admin: new Set<PermissionId>(PERMISSION_IDS),
  dayDirector: new Set([...DAY_PERMISSIONS, ...CLUB_PERMISSIONS]),
  competitionDirector: new Set(DAY_PERMISSIONS.filter(p => p !== 'score:correct_finished')),
  assistant: new Set<PermissionId>([...READ_PERMISSIONS, ...SCORE_PERMISSIONS, 'checkin:write']),
  checkIn: new Set<PermissionId>([...READ_PERMISSIONS, 'checkin:write']),
  // Gestionnaire de club : Mode Club seul, sans saisie d'épreuve (ADR-0054 § 1, amendée le 2026-12-16)
  clubManager: new Set<PermissionId>([...READ_PERMISSIONS, ...CLUB_PERMISSIONS]),
  referee: new Set<PermissionId>([...READ_PERMISSIONS, ...SCORE_PERMISSIONS]),
  public: new Set<PermissionId>(READ_PERMISSIONS),
};

/**
 * Droit historique (AccessRight, contrat actuel jusqu'au lot 3) → permissions du catalogue.
 * Le droit est accordé si le rôle détient l'une de ces permissions (ADR-0054 § 1).
 */
export const LEGACY_RIGHT_PERMISSIONS: Readonly<Record<AccessRight, readonly PermissionId[]>> = {
  'competition:read': ['competition:read'],
  'cards:read': ['cards:read'],
  'competition:write': [
    'competition:create',
    'competition:rename',
    'competition:delete',
    'formula:edit',
    'pools:draw',
    'pools:edit_order',
    'pools:close',
    'tableau:generate',
    'tableau:edit_seeding',
    'tableau:close_round',
  ],
  'structure:write': [
    'pools:draw',
    'pools:edit_order',
    'pools:close',
    'tableau:generate',
    'tableau:edit_seeding',
    'tableau:close_round',
    'tableau:clear',
    'ranking:adjust',
  ],
  'fencers:write': [
    'fencers:create',
    'fencers:update',
    'fencers:delete',
    'fencers:withdraw',
    'fencers:reinstate',
  ],
  'checkin:write': ['checkin:write'],
  'score:write': SCORE_PERMISSIONS,
  'referees:write': ['referees:write', 'referees:assign'],
  'club:read': ['club:read'],
  'club:write': ['club:write'],
  'station:admin': ['station:admin', 'station:manage_accounts'],
  'remote:admin': ['remote:admin'],
};

function legacyRights(role: StationRole): ReadonlySet<AccessRight> {
  const perms = SYSTEM_ROLE_PERMISSIONS[role];
  return new Set(
    ALL_ACCESS_RIGHTS.filter(right => LEGACY_RIGHT_PERMISSIONS[right].some(p => perms.has(p)))
  );
}

/** Matrice historique, dérivée des permissions des rôles système */
export const ROLE_RIGHTS: Readonly<Record<StationRole, ReadonlySet<AccessRight>>> = {
  admin: legacyRights('admin'),
  dayDirector: legacyRights('dayDirector'),
  competitionDirector: legacyRights('competitionDirector'),
  assistant: legacyRights('assistant'),
  checkIn: legacyRights('checkIn'),
  clubManager: legacyRights('clubManager'),
  referee: legacyRights('referee'),
  public: legacyRights('public'),
};

/** Droits qui changent la structure d'une épreuve : bail exigé */
export const LEASED_RIGHTS: ReadonlySet<AccessRight> = new Set<AccessRight>([
  'competition:write',
  'fencers:write',
  'referees:write',
  'structure:write',
]);

const READ_RIGHTS: ReadonlySet<AccessRight> = new Set<AccessRight>(READ);

export interface StationAccount {
  id: string;
  role: StationRole;
  /** Épreuves désignées (assistant, pointage) : vide = toutes les épreuves du poste serveur */
  competitionIds: readonly string[];
  /** Arène du rôle `referee` (jeton bp_token_arena{N}) */
  arena?: number;
}

export interface AccessRequest {
  right: AccessRight;
  /** Épreuve visée, absente pour une opération de la journée ou du poste */
  competitionId?: string;
  /** Arène visée (saisie d'un arbitre) */
  arena?: number;
  /** Poste appelant */
  stationId: string;
  /** Bail de l'épreuve visée */
  lease?: CompetitionLease | null;
}

export type AccessDecision =
  { ok: true } | { ok: false; code: 'permission_denied' | 'lease_required' };

const DENIED: AccessDecision = { ok: false, code: 'permission_denied' };

/** Le compte peut-il transférer un bail ou piloter la journée ? */
export function canManageLeases(account: StationAccount): boolean {
  return account.role === 'admin' || account.role === 'dayDirector';
}

function inScope(account: StationAccount, competitionId: string | undefined): boolean {
  if (account.competitionIds.length === 0) return true;
  return competitionId !== undefined && account.competitionIds.includes(competitionId);
}

/**
 * Décision d'accès. Ordre : droit du rôle, portée du compte, puis bail pour l'orchestration.
 * Le DT d'épreuve orchestre les épreuves dont son poste tient le bail ; il saisit sans bail dans ses
 * épreuves désignées et lit toutes les autres.
 * Admin et DT général ne passent pas outre le bail : ils le transfèrent d'abord.
 */
export function decideAccess(account: StationAccount, req: AccessRequest): AccessDecision {
  if (!ROLE_RIGHTS[account.role].has(req.right)) return DENIED;
  if (READ_RIGHTS.has(req.right)) return { ok: true };

  if (account.role === 'referee') {
    if (account.arena === undefined || req.arena !== account.arena) return DENIED;
  } else if (!inScope(account, req.competitionId)) {
    return DENIED;
  }

  if (req.competitionId !== undefined && LEASED_RIGHTS.has(req.right)) {
    if (!holdsLease(req.lease, req.stationId)) return { ok: false, code: 'lease_required' };
  } else if (req.competitionId === undefined && LEASED_RIGHTS.has(req.right)) {
    // Opération de la journée (inscriptions partagées, épreuves) : DT général ou admin
    if (!canManageLeases(account)) return DENIED;
  }
  return { ok: true };
}

/** Droit accordé à un compte sur une portée (rôle, attribution ou retrait, ADR-0054 § 4) */
export interface Grant {
  permission: PermissionId;
  scope: Scope;
}

/** Permissions effectives d'un compte : accordées par ses rôles et attributions, retraits */
export interface EffectiveAccount {
  id: string;
  grants: readonly Grant[];
  withdrawals: readonly Grant[];
  /** Peut transférer les baux : DT général ou admin (opérations de la journée, ADR-0029) */
  managesLeases: boolean;
}

export interface GrantRequest {
  /** Permissions requises, combinées par ET ; un élément en tableau est un groupe OU */
  permissions: readonly PermissionRequirement[];
  /** Cible, absente pour une opération du poste */
  target?: ScopeTarget;
  /** Poste appelant */
  stationId: string;
  /** Opération d'orchestration : bail exigé en plus de la portée */
  leased?: boolean;
  lease?: CompetitionLease | null;
}

export type GrantDecisionCode = 'permission_denied' | 'scope_denied' | 'lease_required';

export type GrantDecision = { ok: true } | { ok: false; code: GrantDecisionCode };

/** Décision pour une seule permission : null si accordée, sinon le code de refus */
function decidePermission(
  account: EffectiveAccount,
  permission: PermissionId,
  target: ScopeTarget | undefined
): GrantDecisionCode | null {
  const withdrawn = account.withdrawals.some(
    w => w.permission === permission && scopeCovers(w.scope, target)
  );
  if (withdrawn) return 'permission_denied';
  const granted = account.grants.filter(g => g.permission === permission);
  if (granted.length === 0) return 'permission_denied';
  return granted.some(g => scopeCovers(g.scope, target)) ? null : 'scope_denied';
}

/**
 * Décision par permissions et portées (ADR-0054 § 5). Ordre : pour chaque exigence de la liste
 * (ET), une permission accordée sur une portée qui couvre la cible (un groupe OU suffit d'une
 * de ses permissions) ; `scope_denied` si le droit existe ailleurs seulement ; puis bail pour
 * l'orchestration.
 */
export function decideGrantAccess(account: EffectiveAccount, req: GrantRequest): GrantDecision {
  for (const requirement of req.permissions) {
    const group: readonly PermissionId[] = Array.isArray(requirement)
      ? requirement
      : [requirement as PermissionId];
    const codes = group.map(p => decidePermission(account, p, req.target));
    if (codes.includes(null)) continue;
    return {
      ok: false,
      code: codes.includes('scope_denied') ? 'scope_denied' : 'permission_denied',
    };
  }
  // Orchestration hors épreuve (création, saison) : DT général ou admin seulement (ADR-0029)
  if (req.leased && req.target === undefined && !account.managesLeases) {
    return { ok: false, code: 'permission_denied' };
  }
  if (req.leased && req.target !== undefined && !holdsLease(req.lease, req.stationId)) {
    return { ok: false, code: 'lease_required' };
  }
  return { ok: true };
}

/**
 * Permissions effectives d'un compte (ADR-0054 § 2 et § 3) : celles de son rôle système, sur ses
 * épreuves désignées (portée `competition`), sa piste d'arbitre (`arena`) ou tout le poste. Les
 * permissions de lecture valent partout (« lecture : toutes », ADR-0029).
 */
export function effectiveAccount(account: StationAccount): EffectiveAccount {
  const scopes: Scope[] =
    account.role === 'referee'
      ? account.arena === undefined
        ? []
        : [{ type: 'arena', id: String(account.arena) }]
      : account.competitionIds.length === 0
        ? [{ type: 'station' }]
        : account.competitionIds.map(id => ({ type: 'competition', id }));
  const grants: Grant[] = [];
  for (const permission of SYSTEM_ROLE_PERMISSIONS[account.role]) {
    if (permissionRisk(permission) === 'read') {
      grants.push({ permission, scope: { type: 'station' } });
    } else {
      // Une permission n'est accordée que sur les portées que son catalogue accepte (ADR-0054 § 3)
      for (const scope of scopes) {
        if (acceptsScope(permission, scope.type)) grants.push({ permission, scope });
      }
    }
  }
  return { id: account.id, grants, withdrawals: [], managesLeases: canManageLeases(account) };
}

/** Une attribution est-elle valide : la permission accepte le type de portée ? */
export function grantIsValid(grant: Grant): boolean {
  return acceptsScope(grant.permission, grant.scope.type);
}

/**
 * Anti-escalade (ADR-0054 § 2) : un compte ne peut accorder que ce qu'il détient, sur une
 * portée incluse dans la sienne. Conservateur : un doute donne « non ».
 */
export function canGrant(granter: EffectiveAccount, grant: Grant): boolean {
  if (!grantIsValid(grant)) return false;
  return granter.grants.some(
    g => g.permission === grant.permission && scopeWithin(grant.scope, g.scope)
  );
}
