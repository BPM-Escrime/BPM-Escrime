/**
 * BPM - Escrime - Catalogue des permissions et portées du multi-poste (#2526, docs/adr/0054)
 * Identifiant `domaine:action`, catégorie de risque, types de portée acceptés. Règle pure :
 * aucune dépendance (ni React, ni Electron, ni Node, ni base).
 * Licensed under GPL-3.0
 */

export const PERMISSION_RISKS = ['read', 'write', 'destructive', 'admin'] as const;
export type PermissionRisk = (typeof PERMISSION_RISKS)[number];

/** Types de portée (ADR-0054 § 3) */
export const SCOPE_TYPES = [
  'station',
  'competition',
  'phase',
  'pool',
  'tableau_round',
  'piste',
  'arena',
  'match',
  'weapon',
] as const;
export type ScopeType = (typeof SCOPE_TYPES)[number];

/** Portée d'un droit : tout le poste, ou un élément désigné par son identifiant */
export type Scope = { type: 'station' } | { type: Exclude<ScopeType, 'station'>; id: string };

/** Élément visé par une opération : son épreuve et ses parents connus */
export interface ScopeTarget {
  competitionId: string;
  phaseId?: string;
  poolId?: string;
  tableauRoundId?: string;
  pisteId?: string;
  arenaId?: string;
  matchId?: string;
  /** Code d'arme d'une donnée du Mode Club (portée `weapon`, ADR-0054 § 3) */
  weaponCode?: string;
}

interface PermissionDef {
  risk: PermissionRisk;
  /** Types de portée que la permission accepte (refusés à l'écriture de la configuration) */
  scopes: readonly ScopeType[];
}

const SAISIE: readonly ScopeType[] = [
  'station',
  'competition',
  'phase',
  'pool',
  'tableau_round',
  'piste',
  'arena',
  'match',
];
const EPREUVE: readonly ScopeType[] = ['station', 'competition'];
const STRUCTURE: readonly ScopeType[] = ['station', 'competition', 'phase'];
const POULE: readonly ScopeType[] = ['station', 'competition', 'phase', 'pool'];
const TABLEAU: readonly ScopeType[] = ['station', 'competition', 'phase', 'tableau_round'];
const POSTE: readonly ScopeType[] = ['station'];
/** Mode Club : tout le poste, ou une arme (ADR-0054 § 3, amendée le 2026-12-16) */
const CLUB: readonly ScopeType[] = ['station', 'weapon'];

/**
 * Catalogue. Les portées acceptées sont une proposition de cette livraison (l'ADR-0054 renvoie
 * à la liste par permission sans la fixer) : à relire avec la matrice du § 1.
 */
export const PERMISSIONS = {
  'competition:read': { risk: 'read', scopes: EPREUVE },
  'cards:read': { risk: 'read', scopes: EPREUVE },
  'competition:create': { risk: 'write', scopes: POSTE },
  'competition:rename': { risk: 'write', scopes: EPREUVE },
  'competition:delete': { risk: 'destructive', scopes: EPREUVE },
  'formula:edit': { risk: 'write', scopes: EPREUVE },
  'pools:draw': { risk: 'write', scopes: POULE },
  'pools:edit_order': { risk: 'write', scopes: POULE },
  'pools:close': { risk: 'write', scopes: POULE },
  'tableau:generate': { risk: 'write', scopes: TABLEAU },
  'tableau:edit_seeding': { risk: 'write', scopes: TABLEAU },
  'tableau:close_round': { risk: 'write', scopes: TABLEAU },
  'tableau:clear': { risk: 'destructive', scopes: TABLEAU },
  'ranking:adjust': { risk: 'write', scopes: STRUCTURE },
  'fencers:create': { risk: 'write', scopes: EPREUVE },
  'fencers:update': { risk: 'write', scopes: EPREUVE },
  'fencers:delete': { risk: 'destructive', scopes: EPREUVE },
  'fencers:withdraw': { risk: 'write', scopes: EPREUVE },
  'fencers:reinstate': { risk: 'write', scopes: EPREUVE },
  'checkin:write': { risk: 'write', scopes: EPREUVE },
  'score:write_pool': { risk: 'write', scopes: SAISIE },
  'score:write_tableau': { risk: 'write', scopes: SAISIE },
  'score:write_team': { risk: 'write', scopes: SAISIE },
  'score:write_sabre_laser': { risk: 'write', scopes: SAISIE },
  'score:dry_run': { risk: 'write', scopes: SAISIE },
  'score:correct_finished': {
    risk: 'destructive',
    scopes: ['station', 'competition', 'phase', 'match'],
  },
  'referees:write': { risk: 'write', scopes: EPREUVE },
  'referees:assign': { risk: 'write', scopes: EPREUVE },
  'club:read': { risk: 'read', scopes: CLUB },
  'club:write': { risk: 'write', scopes: CLUB },
  'station:admin': { risk: 'admin', scopes: POSTE },
  'remote:admin': { risk: 'admin', scopes: POSTE },
  'station:manage_accounts': { risk: 'admin', scopes: POSTE },
} as const satisfies Record<string, PermissionDef>;

export type PermissionId = keyof typeof PERMISSIONS;

/**
 * Exigence d'une opération (ADR-0054 § 5) : une permission, ou un groupe OU (tableau) dont une
 * seule permission suffit. La liste d'une opération se combine par ET.
 */
export type PermissionRequirement = PermissionId | readonly PermissionId[];

export const PERMISSION_IDS = Object.keys(PERMISSIONS) as PermissionId[];

export function permissionRisk(permission: PermissionId): PermissionRisk {
  return (PERMISSIONS[permission] as PermissionDef).risk;
}

/** La permission accepte-t-elle ce type de portée ? */
export function acceptsScope(permission: PermissionId, type: ScopeType): boolean {
  return (PERMISSIONS[permission] as PermissionDef).scopes.includes(type);
}

/**
 * Une portée couvre-t-elle la cible ? station ⊃ competition ⊃ phase ⊃ pool / tableau_round ;
 * piste, arène et match ne sont couverts que par station, par leur épreuve ou par eux-mêmes.
 * Sans cible (opération du poste), seule la portée station couvre.
 */
export function scopeCovers(scope: Scope, target: ScopeTarget | undefined): boolean {
  if (scope.type === 'station') return true;
  if (target === undefined) return false;
  switch (scope.type) {
    case 'competition':
      return target.competitionId === scope.id;
    case 'phase':
      return target.phaseId === scope.id;
    case 'pool':
      return target.poolId === scope.id;
    case 'tableau_round':
      return target.tableauRoundId === scope.id;
    case 'piste':
      return target.pisteId === scope.id;
    case 'arena':
      return target.arenaId === scope.id;
    case 'match':
      return target.matchId === scope.id;
    case 'weapon':
      return target.weaponCode === scope.id;
  }
}

/**
 * Une portée est-elle incluse dans une autre ? Conservateur : seul le poste ou l'égalité
 * exacte sont prouvés ici ; le doute donne « non » (ADR-0054, anti-escalade).
 */
export function scopeWithin(inner: Scope, outer: Scope): boolean {
  if (outer.type === 'station') return true;
  if (inner.type === 'station') return false;
  return inner.type === outer.type && inner.id === outer.id;
}

/**
 * Préfixes des permissions d'orchestration : bail exigé en plus de la portée (ADR-0054 § 3).
 * Pas `fencers:` : l'inscription des tireurs est une saisie, sans bail, plusieurs postes
 * inscrivent en parallèle (ADR-0029, amendée le 2026-12-15)
 */
const LEASED_PREFIXES = ['competition:', 'formula:', 'pools:', 'tableau:', 'ranking:', 'referees:'];

/** Permission d'orchestration (bail exigé) : écriture d'une épreuve, hors score, pointage et tireurs */
export function isLeasedPermission(permission: PermissionId): boolean {
  return (
    permissionRisk(permission) !== 'read' && LEASED_PREFIXES.some(p => permission.startsWith(p))
  );
}
