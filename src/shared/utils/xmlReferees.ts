/**
 * BPM - Escrime - Arbitres d'une rencontre au XML des résultats (docs/adr/0076, 0084 §8) : le
 * rôle écrit est le rôle enregistré (P, A, V), dans l'ordre P, A…, V. Un match de poule lu par le
 * moteur porte déjà ceux de sa poule quand il n'a pas d'arbitre propre (poule dédoublée : le P et
 * les A de sa piste) ; une poule dédoublée liste ses N principaux, puis ses assistants. Sans rôles (données d'avant la
 * table referee_assignments) : le principal seul, jamais un rôle déduit de la position.
 * Licensed under GPL-3.0
 */
import type { RefereeRole } from '../types';
import { sortRefereeRoles } from '../domain/referees/refereeRoles';

export interface XmlRefereeRole {
  id: string;
  role: RefereeRole;
  strip?: number;
}

type WithRoles = {
  refereeRoles?: ReadonlyArray<{ referee: { id: string }; role: RefereeRole; strip?: number }>;
};

const fromRoles = (list: NonNullable<WithRoles['refereeRoles']>): XmlRefereeRole[] =>
  list.map(e => ({ id: e.referee.id, role: e.role, strip: e.strip ?? 0 }));

/** Arbitres d'une poule : rôles enregistrés ; sinon principal (poule dédoublée : un par piste) */
export function poolXmlReferees(
  pool: WithRoles & { referees?: ReadonlyArray<{ id: string }>; strips?: number[] | null }
): XmlRefereeRole[] {
  if (pool.refereeRoles) return fromRoles(pool.refereeRoles);
  const refs = pool.referees ?? [];
  const split = !!pool.strips && pool.strips.length > 1;
  return (split ? refs : refs.slice(0, 1)).map((r, i) => ({
    id: r.id,
    role: 'P',
    strip: split ? i : 0,
  }));
}

/** Arbitres d'un match : rôles enregistrés ; sinon son principal */
export function matchXmlReferees(
  match: WithRoles & { referee?: { id: string } | null }
): XmlRefereeRole[] {
  if (match.refereeRoles) return fromRoles(match.refereeRoles);
  return match.referee ? [{ id: match.referee.id, role: 'P' }] : [];
}

/** Éléments `<Arbitre REF Role/>` : P (par piste), A (dans l'ordre), V ; arbitre inconnu omis */
export function refereeElements(
  list: readonly XmlRefereeRole[],
  refOf: (id: string) => number | undefined
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const ordered = sortRefereeRoles(
    list.map((r, position) => ({ ...r, refereeId: r.id, strip: r.strip ?? 0, position }))
  );
  for (const r of ordered) {
    const ref = refOf(r.id);
    if (ref == null || seen.has(r.id)) continue;
    seen.add(r.id);
    out.push(`<Arbitre REF="${ref}" Role="${r.role}"/>`);
  }
  return out;
}
