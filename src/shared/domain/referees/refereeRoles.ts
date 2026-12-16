/**
 * BPM - Escrime - Rôles des arbitres d'une rencontre (docs/adr/0084 §1, §3) : principal (P),
 * assistant (A), vidéo (V), codes du schéma FIE.
 * - au plus un P par piste, au plus un V, des A dans l'ordre ; un arbitre, un seul rôle ;
 * - une poule porte P et A, jamais V ; un match de tableau porte P, A et V ;
 * - poule dédoublée (docs/adr/0074 §5, 0084 §1 amendé le 2026-12-16) : sur chaque piste (`strip` =
 *   rang de la piste) son P puis ses A dans l'ordre ; un arbitre sur une seule piste ; jamais V ;
 * - un match de poule reprend les arbitres de sa poule (poule dédoublée : le P et les A de sa
 *   piste), sauf affectation propre au match.
 * Le rôle ne se déduit de la position qu'en compatibilité d'entrée (`rolesFromRefereeIds`).
 * Pur : ni base, ni horloge.
 * Licensed under GPL-3.0
 */
import type { RefereeAssignment, RefereeRole } from '../../types';

export const REFEREE_ROLES: readonly RefereeRole[] = ['P', 'A', 'V'];

/** Rencontre arbitrée et ce qu'elle admet */
export type RefereeTarget =
  /** Poule : `strips` pistes (2 ou plus : poule dédoublée) */
  | { kind: 'pool'; strips: number }
  /** Match de poule ; `split` : poule dédoublée (arbitres de sa piste) */
  | { kind: 'poolMatch'; split: boolean }
  | { kind: 'tableauMatch' };

/** Refus d'une liste d'arbitres : code du catalogue (docs/adr/0009) et message en français */
export interface RoleViolation {
  code: 'referee_already_assigned' | 'invalid_input';
  message: string;
}

const RANK: Record<RefereeRole, number> = { P: 0, A: 1, V: 2 };

/** Ordre de lecture et du XML : P (par piste), A (dans l'ordre), V */
export function sortRefereeRoles<T extends Pick<RefereeAssignment, 'role' | 'strip' | 'position'>>(
  list: readonly T[]
): T[] {
  return [...list].sort(
    (a, b) => RANK[a.role] - RANK[b.role] || a.strip - b.strip || a.position - b.position
  );
}

/** Arbitres d'une rencontre rangés P, A…, V (ordre de saisie gardé dans un même rôle) */
export function orderByRole<T extends { role: RefereeRole }>(list: readonly T[]): T[] {
  return list
    .map((entry, i) => ({ entry, i }))
    .sort((a, b) => RANK[a.entry.role] - RANK[b.entry.role] || a.i - b.i)
    .map(({ entry }) => entry);
}

/** Principal d'une liste d'arbitres avec rôle (de la piste `strip` si donnée) ; undefined : aucun */
export const principalEntry = <T extends { role: RefereeRole; strip?: number }>(
  list: readonly T[],
  strip?: number
): T | undefined =>
  list.find(a => a.role === 'P' && (strip === undefined || (a.strip ?? 0) === strip));

/** Liste rangée : P par piste, A de chaque piste numérotés 0, 1… dans leur ordre, V (piste 0) */
export function normalizeRefereeRoles(list: readonly RefereeAssignment[]): RefereeAssignment[] {
  const assistants = new Map<number, number>();
  return sortRefereeRoles(list).map(a => {
    const strip = a.role === 'V' ? 0 : a.strip;
    const position = a.role === 'A' ? (assistants.get(strip) ?? 0) : 0;
    if (a.role === 'A') assistants.set(strip, position + 1);
    return { refereeId: a.refereeId, role: a.role, strip, position };
  });
}

/** Rôles qu'une rencontre admet : P et A en poule, P, A et V en tableau (docs/adr/0084 §1) */
export const allowedRoles = (target: RefereeTarget): readonly RefereeRole[] =>
  target.kind === 'tableauMatch' ? REFEREE_ROLES : ['P', 'A'];

const ROLE_LABEL: Record<RefereeRole, string> = { P: 'principal', A: 'assistant', V: 'vidéo' };

/** Contrôle d'une liste d'arbitres d'une rencontre (docs/adr/0084 §1, §6) ; null : conforme */
export function checkRefereeRoles(
  list: readonly RefereeAssignment[],
  target: RefereeTarget
): RoleViolation | null {
  const allowed = allowedRoles(target);
  const strips = target.kind === 'pool' ? Math.max(1, target.strips) : 1;
  const seen = new Set<string>();
  const principals = new Set<number>();
  let video = false;
  for (const a of list) {
    if (!REFEREE_ROLES.includes(a.role))
      return { code: 'invalid_input', message: `Rôle inconnu : ${String(a.role)} (P, A ou V)` };
    if (!allowed.includes(a.role)) {
      const where =
        target.kind === 'tableauMatch'
          ? 'ce match'
          : target.kind === 'pool'
            ? 'une poule (principal et assistants seulement)'
            : 'un match de poule (principal et assistants seulement)';
      return { code: 'invalid_input', message: `Rôle ${ROLE_LABEL[a.role]} refusé pour ${where}` };
    }
    if (
      !Number.isInteger(a.strip) ||
      a.strip < 0 ||
      a.strip >= strips ||
      (a.role === 'V' && a.strip !== 0)
    )
      return {
        code: 'invalid_input',
        message:
          strips > 1
            ? `Piste ${a.strip} hors de la poule dédoublée (rang 0 à ${strips - 1})`
            : 'Piste réservée aux arbitres d’une poule dédoublée',
      };
    if (seen.has(a.refereeId))
      return {
        code: 'referee_already_assigned',
        message:
          strips > 1
            ? `Arbitre ${a.refereeId} : une seule piste et un seul rôle dans la poule`
            : `Arbitre ${a.refereeId} : un seul rôle sur une rencontre`,
      };
    seen.add(a.refereeId);
    if (a.role === 'P') {
      if (principals.has(a.strip))
        return {
          code: 'referee_already_assigned',
          message:
            strips > 1
              ? `Deux principaux sur la piste de rang ${a.strip}`
              : 'Deux arbitres principaux sur une rencontre',
        };
      principals.add(a.strip);
    }
    if (a.role === 'V') {
      if (video)
        return {
          code: 'referee_already_assigned',
          message: 'Deux arbitres vidéo sur une rencontre',
        };
      video = true;
    }
  }
  // Poule dédoublée : la liste des principaux est sans trou (docs/adr/0074 §5), et un assistant
  // n'a de piste que si elle a son principal
  if (target.kind === 'pool' && strips > 1) {
    for (let i = 0; i < strips; i++) {
      if (principals.has(i)) continue;
      if (list.some(a => a.strip >= i && a.role !== 'V'))
        return {
          code: 'invalid_input',
          message: `Piste de rang ${i} sans principal : choisir d’abord le principal de chaque piste, sans trou`,
        };
    }
  }
  return null;
}

/**
 * Compatibilité d'entrée (`refereeIds`, docs/adr/0084 §5) : premier P, suivants A ; poule
 * dédoublée : un P par piste, dans l'ordre des pistes.
 */
export function rolesFromRefereeIds(ids: readonly string[], split: boolean): RefereeAssignment[] {
  return ids.map((refereeId, i) =>
    split
      ? { refereeId, role: 'P' as const, strip: i, position: 0 }
      : i === 0
        ? { refereeId, role: 'P' as const, strip: 0, position: 0 }
        : { refereeId, role: 'A' as const, strip: 0, position: i - 1 }
  );
}

/** Liste fournie avec les rôles (`referees`) : assistants de chaque piste dans l'ordre donné */
export function rolesFromInput(
  entries: ReadonlyArray<{ refereeId: string; role: RefereeRole; strip?: number }>
): RefereeAssignment[] {
  const assistants = new Map<number, number>();
  return entries.map(e => {
    const strip = e.strip ?? 0;
    const position = e.role === 'A' ? (assistants.get(strip) ?? 0) : 0;
    if (e.role === 'A') assistants.set(strip, position + 1);
    return { refereeId: e.refereeId, role: e.role, strip, position };
  });
}

/** Principaux, dans l'ordre des pistes */
export const principalIds = (list: readonly RefereeAssignment[]): string[] =>
  sortRefereeRoles(list.filter(a => a.role === 'P')).map(a => a.refereeId);

/** Principal d'une piste (0 : rencontre ordinaire) ; null : aucun */
export const principalOf = (list: readonly RefereeAssignment[], strip = 0): string | null =>
  list.find(a => a.role === 'P' && a.strip === strip)?.refereeId ?? null;

/**
 * Arbitres hérités par un match de poule : ceux de sa poule ; poule dédoublée (`series` = rang de
 * la piste du match) : le principal et les assistants de sa piste (docs/adr/0084 §1).
 */
export function inheritedMatchRoles(
  poolRoles: readonly RefereeAssignment[],
  series: number | null
): RefereeAssignment[] {
  if (series === null) return normalizeRefereeRoles(poolRoles);
  return normalizeRefereeRoles(
    poolRoles.filter(a => a.role !== 'V' && a.strip === series).map(a => ({ ...a, strip: 0 }))
  );
}

/** Arbitres d'un match de poule : affectation propre, sinon ceux de sa poule */
export function effectiveMatchRoles(
  own: readonly RefereeAssignment[],
  poolRoles: readonly RefereeAssignment[],
  series: number | null
): RefereeAssignment[] {
  return own.length > 0 ? normalizeRefereeRoles(own) : inheritedMatchRoles(poolRoles, series);
}

/** Deux listes identiques, rôles et ordre compris */
export function sameRefereeRoles(
  a: readonly RefereeAssignment[],
  b: readonly RefereeAssignment[]
): boolean {
  const x = normalizeRefereeRoles(a);
  const y = normalizeRefereeRoles(b);
  return (
    x.length === y.length &&
    x.every(
      (e, i) =>
        e.refereeId === y[i].refereeId &&
        e.role === y[i].role &&
        e.strip === y[i].strip &&
        e.position === y[i].position
    )
  );
}

/**
 * Un arbitre posé dans un rôle (`assignReferee`, docs/adr/0084 §5) :
 * - P : remplace le principal de la piste ; A : ajouté en dernier sur la piste ; V : ajouté (un
 *   seul V) ;
 * - déjà sur la rencontre dans un autre rôle de la même piste : il y est déplacé ;
 * - arbitre d'une autre piste (poule dédoublée) : refus, les pistes jouent en même temps ;
 * - `refereeId` null : retire le principal de la piste, les assistants de la piste, ou l'arbitre
 *   vidéo.
 */
export function withRefereeRole(
  list: readonly RefereeAssignment[],
  refereeId: string | null,
  role: RefereeRole,
  strip = 0
): RefereeAssignment[] | RoleViolation {
  if (refereeId === null) {
    return normalizeRefereeRoles(
      list.filter(a => !(a.role === role && (role === 'V' || a.strip === strip)))
    );
  }
  const at = role === 'V' ? 0 : strip;
  const current = list.find(a => a.refereeId === refereeId);
  if (current && current.role !== 'V' && role !== 'V' && current.strip !== at)
    return {
      code: 'referee_already_assigned',
      message: `Arbitre ${refereeId} : déjà sur une autre piste de la rencontre`,
    };
  if (current && current.role === role && (role === 'V' || current.strip === at))
    return normalizeRefereeRoles(list);
  const rest = list.filter(a => a.refereeId !== refereeId);
  if (role === 'V' && rest.some(a => a.role === 'V'))
    return {
      code: 'referee_already_assigned',
      message: 'Un arbitre vidéo est déjà posé : le retirer d’abord',
    };
  const kept = role === 'P' ? rest.filter(a => !(a.role === 'P' && a.strip === at)) : rest;
  const position = role === 'A' ? kept.filter(a => a.role === 'A' && a.strip === at).length : 0;
  return normalizeRefereeRoles([...kept, { refereeId, role, strip: at, position }]);
}

export const isRoleViolation = (
  v: RefereeAssignment[] | RoleViolation | null
): v is RoleViolation => !!v && !Array.isArray(v);
