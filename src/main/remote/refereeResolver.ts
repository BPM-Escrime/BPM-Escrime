/**
 * BPM - Escrime - Résolution des arbitres de la session distante (#1240)
 * Fonctions pures : la session et la base restent dans le serveur (contexte injecté).
 * Licensed under GPL-3.0
 */
import type { RemoteSession } from '../../shared/types/remote';
import {
  allConsolationBrackets,
  allPlates,
  allTableauMatches,
} from '../../shared/domain/ranking/splitGroups';
import { seriesRefereeOf } from '../../shared/domain/pools/splitPool';
import type { RefereeAssignment } from '../../shared/types';
import {
  inheritedMatchRoles,
  normalizeRefereeRoles,
} from '../../shared/domain/referees/refereeRoles';

export interface ResolvedReferee {
  id: string;
  name: string;
}

/** Arbitre tel que stocké dans session_state / envoyé par l'appli. */
interface RefLike {
  id?: string;
  name?: string;
  firstName?: string;
  lastName?: string;
}

/** Entrée loosely typée de session_state (poule, match…). */
export interface StateEntry {
  id?: string;
  referees?: unknown;
  /** Pistes d'une poule dédoublée (docs/adr/0074 §3) */
  strips?: unknown;
  referee?: RefLike;
  refereeId?: string | null;
  matches?: unknown;
}

interface SessionStateLike {
  pools?: unknown;
  tableauMatches?: unknown;
  consolationBrackets?: unknown;
}

const asList = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const refsOf = (e: StateEntry | undefined): RefLike[] =>
  asList<RefLike>(e?.referees).filter(r => r?.id);

export interface RefereeResolverContext {
  getSession(): RemoteSession | null;
  /** Liste des arbitres de la session, rafraîchie depuis la base. */
  getSessionReferees(): RemoteSession['referees'];
  /** État de session JSON brut (lu en SessionStateLike) */
  getSessionState(competitionId: string): unknown;
  /**
   * Arbitres de l'épreuve avec leur rôle (table referee_assignments, docs/adr/0084 §2) : l'état
   * de session ne porte plus que le principal, la table est la source des arbitres d'une rencontre.
   */
  getRefereeAssignments(competitionId: string): StoredRoleLike[];
}

/** Ligne de la table des arbitres d'une rencontre (poule ou match) */
export interface StoredRoleLike extends RefereeAssignment {
  targetKind: 'pool' | 'match';
  targetId: string;
}

/** Arbitres d'une rencontre dans la table, rangés P, A…, V (docs/adr/0084 §8, §9) */
function tableRoles(
  ctx: RefereeResolverContext,
  competitionId: string,
  kind: StoredRoleLike['targetKind'],
  targetId: string
): RefereeAssignment[] {
  try {
    return normalizeRefereeRoles(
      ctx
        .getRefereeAssignments(competitionId)
        .filter(a => a.targetKind === kind && a.targetId === targetId)
    );
  } catch {
    return [];
  }
}

/** Nom d'un arbitre : session d'abord, sinon les champs du payload. */
function refereeName(ctx: RefereeResolverContext, r: RefLike): string {
  return (
    resolveReferee(ctx, r.id)?.name ??
    ([r.lastName, r.firstName].filter(Boolean).join(' ') || r.name || '')
  );
}

/** id = arbitre principal ; name = tous les arbitres, séparés par « / ». */
function joinReferees(ctx: RefereeResolverContext, refs: RefLike[]): ResolvedReferee {
  const names = refs.map(r => refereeName(ctx, r));
  return { id: refs[0].id as string, name: names.filter(Boolean).join(' / ') };
}

/** Arbitres de la table joints par « / » : principal, puis assistants dans l'ordre, puis vidéo */
function joinRoles(ctx: RefereeResolverContext, list: RefereeAssignment[]): ResolvedReferee | null {
  const refs = list.map(a => ({ id: a.refereeId }));
  if (refs.length === 0) return null;
  const principal = list.find(a => a.role === 'P')?.refereeId ?? refs[0].id;
  return { id: principal, name: joinReferees(ctx, refs).name };
}

export function resolveReferee(
  ctx: RefereeResolverContext,
  refereeId?: string | null
): ResolvedReferee | null {
  const session = ctx.getSession();
  if (!refereeId || !session) return null;
  const ref =
    (session.referees ?? []).find(r => r.id === refereeId) ??
    ctx.getSessionReferees().find(r => r.id === refereeId);
  return ref ? { id: ref.id, name: ref.name } : null;
}

/**
 * Arbitre(s) assigné(s) à la poule (session_state), pour pré-remplir la tablette (#908).
 * Poule dédoublée et `strip` donné : l'arbitre de la série de cette piste seul (docs/adr/0074 §5).
 */
export function resolvePoolReferee(
  ctx: RefereeResolverContext,
  poolId?: string | null,
  strip?: number | null
): ResolvedReferee | null {
  const session = ctx.getSession();
  if (!poolId || !session) return null;
  try {
    const state = ctx.getSessionState(session.competitionId) as SessionStateLike | null;
    const pool = asList<StateEntry>(state?.pools).find(p => p?.id === poolId);
    const strips = asList<number>(pool?.strips);
    // Table : le principal et les assistants (poule dédoublée : ceux de la piste)
    const roles = tableRoles(ctx, session.competitionId, 'pool', poolId);
    if (roles.length > 0) {
      const series = strips.length > 1 && strip != null ? strips.indexOf(strip) : null;
      return joinRoles(ctx, inheritedMatchRoles(roles, series === -1 ? null : series));
    }
    if (strips.length > 1 && strip != null) {
      const ref = seriesRefereeOf({ strips, referees: refsOf(pool) }, { strip });
      return ref ? joinReferees(ctx, [ref]) : null;
    }
    const refs = refsOf(pool);
    return refs.length === 0 ? null : joinReferees(ctx, refs);
  } catch {
    return null;
  }
}

/**
 * Arbitres multiples d'un match de tableau (session_state, mode expert, #908).
 * Ne renvoie qu'avec ≥ 2 arbitres ; sinon le refereeId du match suffit.
 */
export function resolveTableauMatchReferees(
  ctx: RefereeResolverContext,
  matchId?: string | null
): ResolvedReferee | null {
  const session = ctx.getSession();
  if (!matchId || !session) return null;
  try {
    const state = ctx.getSessionState(session.competitionId) as SessionStateLike | null;
    // Tableau unique ou tableaux des groupes (docs/adr/0024)
    const roles = tableRoles(
      ctx,
      session.competitionId,
      'match',
      `${session.competitionId}-${matchId}`
    );
    if (roles.length > 0) return roles.length < 2 ? null : joinRoles(ctx, roles);
    const raw = (state ?? {}) as Record<string, unknown>;
    const all = [
      ...(allTableauMatches(raw) as unknown as StateEntry[]),
      ...allConsolationBrackets(raw).flatMap(b => b.matches as unknown as StateEntry[]),
      // Consolante (docs/adr/0078)
      ...allPlates(raw).flatMap(p => p.matches as unknown as StateEntry[]),
    ];
    const refs = refsOf(all.find(x => x?.id === matchId));
    return refs.length < 2 ? null : joinReferees(ctx, refs);
  } catch {
    return null;
  }
}

/**
 * Arbitres d'un match de poule : les siens dans la table, sinon ceux de sa poule (poule dédoublée :
 * ceux de sa piste), joints par « / » (docs/adr/0084 §9). Un arbitre posé sur le match en mémoire
 * seulement (séance d'entraînement) et différent du principal de la table l'emporte seul.
 */
export function resolvePoolMatchReferees(
  ctx: RefereeResolverContext,
  m: { id?: string; poolId?: string | null; strip?: number | null } & StateEntry
): ResolvedReferee | null {
  const explicitId = m.refereeId ?? m.referee?.id;
  const session = ctx.getSession();
  let eff: ResolvedReferee | null = null;
  if (session && m.id) {
    const own = tableRoles(ctx, session.competitionId, 'match', m.id);
    eff = own.length > 0 ? joinRoles(ctx, own) : resolvePoolReferee(ctx, m.poolId, m.strip);
  }
  if (explicitId && eff?.id !== explicitId) return resolveReferee(ctx, explicitId) ?? eff;
  return eff ?? resolveReferee(ctx, explicitId);
}

/**
 * Arbitre(s) d'un match de tableau envoyé par l'appli : ceux de la table (principal, assistants,
 * vidéo, docs/adr/0084 §9), sinon referees (mode expert), sinon referee (#977).
 */
export function resolveDeMatchReferee(
  ctx: RefereeResolverContext,
  m: StateEntry | null | undefined
): ResolvedReferee | null {
  const session = ctx.getSession();
  if (session && m?.id) {
    const roles = tableRoles(
      ctx,
      session.competitionId,
      'match',
      `${session.competitionId}-${m.id}`
    );
    const joined = joinRoles(ctx, roles);
    if (joined) return joined;
  }
  const refs = refsOf(m ?? undefined);
  if (refs.length === 0 && m?.referee?.id) refs.push(m.referee);
  if (refs.length === 0) return resolveReferee(ctx, m?.refereeId);
  return joinReferees(ctx, refs);
}
