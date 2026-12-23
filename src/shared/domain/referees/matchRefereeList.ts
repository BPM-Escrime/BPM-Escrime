/**
 * BPM - Escrime - Liste d'arbitres d'un match après l'affectation automatique (docs/adr/0084 §3, §5)
 * La liste écrite remplace la précédente : les rôles que la passe n'a pas pourvus sont gardés.
 * Licensed under GPL-3.0
 */
import type { RefereeRole } from '../../types';

export interface MatchRefereeEntry {
  refereeId: string;
  role: RefereeRole;
}

/** Principal, rôles trouvés par le moteur, puis les autres arbitres déjà posés dans un autre rôle */
export function matchRefereeList(
  principalId: string,
  found: readonly MatchRefereeEntry[],
  existing: readonly MatchRefereeEntry[]
): MatchRefereeEntry[] {
  const roles = new Set(found.map(e => e.role));
  const ids = new Set([principalId, ...found.map(e => e.refereeId)]);
  const kept = existing.filter(e => e.role !== 'P' && !roles.has(e.role) && !ids.has(e.refereeId));
  return [{ refereeId: principalId, role: 'P' }, ...found, ...kept];
}
