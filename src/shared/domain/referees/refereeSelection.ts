/**
 * BPM - Escrime - Choix des arbitres d'une poule à l'écran (docs/adr/0084 §1) : l'ordre de
 * sélection donne le rôle, le premier choisi est P, les suivants A (A1, A2…) ; poule dédoublée
 * (docs/adr/0074 §5) : une sélection par piste (rang 0 à N − 1), son P puis ses A, un arbitre sur
 * une seule piste. Règles pures de l'écran ; le moteur contrôle et enregistre (assignMatches).
 * Licensed under GPL-3.0
 */
import type { RefereeRole } from '../../types';

/** Arbitre choisi pour une poule, avec le rôle que son rang lui donne */
export interface SelectedRefereeRole {
  refereeId: string;
  role: 'P' | 'A';
  /** Rang de la piste dans une poule dédoublée (0 à N − 1) ; 0 sinon */
  strip: number;
}

/** Sélection : une liste d'identifiants dans l'ordre de choix, par piste (une seule hors dédoublée) */
export type RefereeSelection = string[][];

/** Sélection vide pour `strips` pistes (au moins une) */
export const emptySelection = (strips: number): RefereeSelection =>
  Array.from({ length: Math.max(1, strips) }, () => []);

/** Rôles de la sélection : sur chaque piste, le premier est P, les suivants A */
export function rolesOfSelection(selection: RefereeSelection): SelectedRefereeRole[] {
  return selection.flatMap((ids, strip) =>
    ids.map((refereeId, i) => ({
      refereeId,
      role: i === 0 ? ('P' as const) : ('A' as const),
      strip,
    }))
  );
}

/** Sélection d'une liste d'arbitres avec leur piste, dans l'ordre donné pour chaque piste */
export function selectionOfRoles(
  entries: ReadonlyArray<{ refereeId: string; strip: number }>,
  strips: number
): RefereeSelection {
  const out = emptySelection(strips);
  for (const e of entries) {
    const strip = Math.min(Math.max(0, e.strip), out.length - 1);
    out[strip].push(e.refereeId);
  }
  return out;
}

/**
 * Une piste accepte un arbitre de plus : toujours si elle en a déjà un ; sinon l'arbitre ajouté y
 * serait son principal, et le principal d'une piste ne se pose qu'après celui de chaque piste
 * précédente (docs/adr/0074 §5 : la liste des principaux est sans trou).
 */
export function canSelectOnStrip(selection: RefereeSelection, strip: number): boolean {
  if ((selection[strip]?.length ?? 0) > 0) return true;
  return selection.slice(0, strip).every(ids => ids.length > 0);
}

/** Raison pour laquelle un clic sur un arbitre est sans effet ; null : le clic s'applique */
export type SelectionBlock =
  /** Choisi sur une autre piste : les pistes jouent en même temps, il n'est pas déplacé */
  | 'other_strip'
  /** Ajout d'un principal sur une piste dont une précédente n'a pas le sien */
  | 'needs_previous'
  /** Retrait du dernier arbitre d'une piste alors qu'une piste suivante en a encore */
  | 'holds_next';

/** Ce qui empêche un clic sur `refereeId` pour la piste `strip` (docs/adr/0074 §5, 0084 §1) */
export function selectionBlock(
  selection: RefereeSelection,
  strip: number,
  refereeId: string
): SelectionBlock | null {
  const at = stripOfReferee(selection, refereeId);
  if (at === null) return canSelectOnStrip(selection, strip) ? null : 'needs_previous';
  if (at !== strip) return 'other_strip';
  // Retrait : la liste des principaux reste sans trou
  if (selection[strip].length === 1 && selection.slice(strip + 1).some(ids => ids.length > 0))
    return 'holds_next';
  return null;
}

/**
 * Sélection après un clic sur un arbitre : retiré s'il est déjà choisi sur cette piste, ajouté en
 * dernier sinon. Sans effet (sélection rendue telle quelle) quand `selectionBlock` le refuse : arbitre
 * d'une autre piste, principal d'une piste dont une précédente n'a pas le sien, dernier arbitre d'une
 * piste alors qu'une suivante en a encore (liste des principaux sans trou).
 */
export function toggleInSelection(
  selection: RefereeSelection,
  strip: number,
  refereeId: string
): RefereeSelection {
  if (selectionBlock(selection, strip, refereeId) !== null) return selection;
  return selection.map((ids, i) =>
    i !== strip
      ? ids
      : ids.includes(refereeId)
        ? ids.filter(id => id !== refereeId)
        : [...ids, refereeId]
  );
}

/** Piste sur laquelle l'arbitre est choisi ; null : pas choisi */
export function stripOfReferee(selection: RefereeSelection, refereeId: string): number | null {
  const i = selection.findIndex(ids => ids.includes(refereeId));
  return i < 0 ? null : i;
}

/**
 * Sélection quand le nombre de pistes de la poule change : à une piste, tous les arbitres sont
 * gardés dans l'ordre (le premier P, les autres A) ; à plusieurs, les pistes en trop sont
 * retirées avec leurs arbitres.
 */
export function resizeSelection(selection: RefereeSelection, strips: number): RefereeSelection {
  const count = Math.max(1, strips);
  if (count === 1) return [selection.flat()];
  return Array.from({ length: count }, (_, i) => selection[i] ?? []);
}

/** Libellés de rôle des arbitres, dans l'ordre : P, A1, A2… (A numérotés par piste) */
export function roleLabels(
  entries: ReadonlyArray<{ role: 'P' | 'A' | 'V'; strip?: number }>
): string[] {
  const assistants = new Map<number, number>();
  return entries.map(e => {
    if (e.role !== 'A') return e.role;
    const strip = e.strip ?? 0;
    const n = (assistants.get(strip) ?? 0) + 1;
    assistants.set(strip, n);
    return `A${n}`;
  });
}

/**
 * Rôle donné à un arbitre ajouté d'un clic à un match dont `roles` sont déjà posés : principal
 * tant qu'il n'y en a pas, assistant ensuite ; le rôle se change après coup (docs/adr/0084 §1).
 */
export const nextRoleOnAdd = (roles: readonly RefereeRole[]): RefereeRole =>
  roles.includes('P') ? 'A' : 'P';
