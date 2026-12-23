/**
 * BPM - Escrime - Arbitres des matchs à l'affectation automatique de l'onglet Arbitres
 * (docs/adr/0084 §3, §5, §6). La liste écrite remplace la précédente : les rôles demandés par le
 * réglage sont repourvus, les autres gardés ; un arbitre gardé n'est candidat nulle part ailleurs.
 * Licensed under GPL-3.0
 */
import type { Match, RefereeRole } from '../../types';
import { extraRolesForRound, type ResolvedRefereeRoles } from './refereeingSettings';

export interface MatchRefereeEntry {
  refereeId: string;
  role: RefereeRole;
}

type RoledMatch = Pick<Match, 'id' | 'poolId' | 'round' | 'refereeRoles'>;

/** Rôles que la passe doit pourvoir sur ce match (poule : assistant seul, jamais de vidéo) */
function askedRoles(match: RoledMatch, roles: ResolvedRefereeRoles): readonly RefereeRole[] {
  if (match.poolId) return roles.assistant.pools ? ['A'] : [];
  return extraRolesForRound(roles, match.round ?? 0);
}

/** Assistants et vidéo déjà posés sur le match */
function extras(match: RoledMatch): MatchRefereeEntry[] {
  return (match.refereeRoles ?? [])
    .filter(e => e.role !== 'P')
    .map(e => ({ refereeId: e.referee.id, role: e.role }));
}

/**
 * Arbitres gardés (match verrouillé, ou rôle que le réglage ne demande pas) : écartés des
 * candidats, pour ne jamais être posés sur deux matchs simultanés
 */
export function keptRefereeIds(
  matches: readonly RoledMatch[],
  roles: ResolvedRefereeRoles,
  locked: ReadonlySet<string>
): Set<string> {
  return new Set(
    matches.flatMap(m => {
      const asked = locked.has(m.id) ? [] : askedRoles(m, roles);
      return extras(m)
        .filter(e => !asked.includes(e.role))
        .map(e => e.refereeId);
    })
  );
}

/**
 * Liste complète à écrire pour un match non verrouillé, ou null si seul le principal change.
 * Sans principal trouvé, un match dont un rôle demandé était pourvu perd ses arbitres.
 */
export function matchRefereeList(
  match: RoledMatch,
  roles: ResolvedRefereeRoles,
  principalId: string | undefined,
  found: readonly MatchRefereeEntry[]
): MatchRefereeEntry[] | null {
  const asked = askedRoles(match, roles);
  const replaced = extras(match).some(e => asked.includes(e.role));
  if (!principalId) return replaced ? [] : null;
  if (found.length === 0 && !replaced) return null;
  const ids = new Set([principalId, ...found.map(e => e.refereeId)]);
  const kept = extras(match).filter(e => !asked.includes(e.role) && !ids.has(e.refereeId));
  return [{ refereeId: principalId, role: 'P' }, ...found, ...kept];
}
