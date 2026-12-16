/**
 * BPM - Escrime - Arbitres d'une poule avec leur rôle, côté écran (docs/adr/0084 §1, §9)
 * Le rôle vient de l'ordre de sélection (shared/domain/referees/refereeSelection) ; le moteur
 * contrôle et enregistre. `refereeRoles` (lecture du moteur) donne rôle et piste d'une poule
 * lancée ; sans lui, seul le principal connu est P : la position ne donne jamais un rôle.
 * Licensed under GPL-3.0
 */
import type { Pool, Referee } from '../../../shared/types';
import { orderByRole, principalEntry } from '../../../shared/domain/referees/refereeRoles';
import {
  resizeSelection,
  roleLabels,
  rolesOfSelection,
  selectionOfRoles,
  type RefereeSelection,
} from '../../../shared/domain/referees/refereeSelection';

/** Arbitre d'une poule avec son rôle (P ou A) et sa piste (rang dans une poule dédoublée) */
export interface PoolRefereePick {
  referee: Referee;
  role: 'P' | 'A';
  strip: number;
}

type PoolRefereeFields = Pick<Pool, 'referees' | 'refereeRoles'>;

/**
 * Sélection de la poule, par piste : les rôles du moteur (`refereeRoles`, présents dans toute
 * lecture de l'état). Sans eux, aucun rôle n'est déduit de la position : seul le principal connu
 * (`referees[0]`) est P, sur la première piste.
 */
export function selectionOfPool(pool: PoolRefereeFields, strips: number): RefereeSelection {
  const count = Math.max(1, strips);
  const roles = pool.refereeRoles?.filter(e => e.role !== 'V');
  if (roles?.length)
    return selectionOfRoles(
      roles.map(e => ({ refereeId: e.referee.id, strip: e.strip })),
      count
    );
  const principal = pool.referees?.[0];
  return selectionOfRoles(principal ? [{ refereeId: principal.id, strip: 0 }] : [], count);
}

/** Sélection des arbitres déjà choisis, par piste */
export const selectionOfPicks = (
  picks: readonly PoolRefereePick[],
  strips: number
): RefereeSelection =>
  selectionOfRoles(
    picks.map(p => ({ refereeId: p.referee.id, strip: p.strip })),
    strips
  );

/** Arbitres choisis avec leur rôle, d'après la sélection ; les inconnus de `byId` sont ignorés */
export function picksOfSelection(
  selection: RefereeSelection,
  byId: ReadonlyMap<string, Referee>
): PoolRefereePick[] {
  return rolesOfSelection(selection).flatMap(r => {
    const referee = byId.get(r.refereeId);
    return referee ? [{ referee, role: r.role, strip: r.strip }] : [];
  });
}

/** Arbitres de la poule avec leur rôle (pistes : nombre de pistes de la poule, 1 hors dédoublée) */
export function picksOfPool(pool: PoolRefereeFields, strips: number): PoolRefereePick[] {
  const byId = new Map((pool.referees ?? []).map(r => [r.id, r] as const));
  for (const e of pool.refereeRoles ?? [])
    if (!byId.has(e.referee.id)) byId.set(e.referee.id, e.referee as Referee);
  return picksOfSelection(selectionOfPool(pool, strips), byId);
}

/** Poule avec ses arbitres choisis : principaux d'abord (`referees`), puis les assistants */
export function withPicks<T extends PoolRefereeFields>(
  pool: T,
  picks: PoolRefereePick[]
): Omit<T, 'referees' | 'refereeRoles'> & Pick<Pool, 'referees' | 'refereeRoles'> {
  const ordered = orderByRole(picks);
  return {
    ...pool,
    referees: ordered.map(p => p.referee),
    refereeRoles: picks.map(p => ({
      referee: { id: p.referee.id, firstName: p.referee.firstName, lastName: p.referee.lastName },
      role: p.role,
      strip: p.strip,
    })),
  };
}

/** Principal de chaque piste (rang 0 à count − 1) ; undefined : piste sans principal */
export const principalsByStrip = (
  picks: readonly PoolRefereePick[],
  count: number
): Array<Referee | undefined> =>
  Array.from({ length: Math.max(1, count) }, (_, strip) => principalEntry(picks, strip)?.referee);

/** Arbitres de la poule tels que le contrat les reçoit (`referees` de assignMatches) */
export const refereeInputsOfPicks = (
  picks: readonly PoolRefereePick[]
): Array<{ refereeId: string; role: 'P' | 'A'; strip: number }> =>
  picks.map(p => ({ refereeId: p.referee.id, role: p.role, strip: p.strip }));

/** Arbitres avec leur rôle pour une infobulle : « P : Nom Prénom, A1 : Nom Prénom » */
export function refereeRoleList(picks: readonly PoolRefereePick[]): string {
  const labels = roleLabels(picks);
  return picks
    .map((p, i) => `${labels[i]} : ${p.referee.lastName} ${p.referee.firstName}`)
    .join(', ');
}

/**
 * Arbitres d'une poule quand son nombre de pistes passe de `from` à `to` (poule dédoublée) :
 * à une piste tous restent dans l'ordre, à plusieurs les pistes en trop sont retirées
 */
export function resizePoolReferees(
  pool: PoolRefereeFields,
  from: number,
  to: number
): Pick<Pool, 'referees' | 'refereeRoles'> {
  const picks = picksOfPool(pool, from);
  const byId = new Map(picks.map(p => [p.referee.id, p.referee] as const));
  const next = picksOfSelection(resizeSelection(selectionOfPicks(picks, from), to), byId);
  const { referees, refereeRoles } = withPicks({ referees: [], refereeRoles: [] }, next);
  return { referees, refereeRoles };
}
