/**
 * BPM - Escrime - Cellules d'un Kata (docs/adr/0125 § 1, 0088, 0089 § 3) : ordre et connexions
 * déclarés, mise en forme du bulletin, saisie d'une passe. Fonctions pures, sans calcul de note.
 * Licensed under GPL-3.0
 */
import type { CellMark, Mark, PassMark } from './artistic.types';
import type { DeclaredCell } from './choreImport';

export interface KataOrder {
  /** Cellules du règlement, dans l'ordre de la feuille. */
  readonly order: readonly string[];
  /** Cellules suivies d'une connexion déclarée. */
  readonly connected: readonly string[];
  /** Faux : ordre du règlement, rien de déclaré n'a servi. */
  readonly declared: boolean;
}

/**
 * Ordre déclaré, si les cellules du fichier donnent chaque forme du règlement une seule fois (`F1` :
 * première cellule du règlement…). Sinon ordre du règlement et aucune connexion, jamais deviné.
 */
export function kataOrderOf(
  cellIds: readonly string[],
  declared: readonly DeclaredCell[] | undefined
): KataOrder {
  const order = (declared ?? []).map(c => (c.form ? cellIds[Number(c.form.slice(1)) - 1] : ''));
  if (order.length !== cellIds.length || !cellIds.every(id => order.includes(id)))
    return { order: cellIds, connected: [], declared: false };
  return {
    order,
    connected: order.filter((_, i) => i < order.length - 1 && declared![i].connected),
    declared: true,
  };
}

/** Ajoute (`+1`) ou retire (`-1`) une faute à une passe ; une passe manquée ou vide redevient jouée. */
export function patchFault(pass: PassMark | null, faultId: string, by: 1 | -1): PassMark {
  const faults = { ...(pass?.missed ? {} : pass?.faults) };
  const times = (faults[faultId] ?? 0) + by;
  if (times > 0) faults[faultId] = times;
  else delete faults[faultId];
  return { faults };
}

const sameRecord = (
  a: Readonly<Record<string, unknown>> = {},
  b: Readonly<Record<string, unknown>> = {},
  absent: unknown
) => [...Object.keys(a), ...Object.keys(b)].every(k => (a[k] ?? absent) === (b[k] ?? absent));

const samePass = (a: PassMark | null = null, b: PassMark | null = null) =>
  a === null || b === null
    ? a === b
    : !!a.missed === !!b.missed && sameRecord(a.faults, b.faults, 0);

/** Même saisie : la renvoyer serait un doublon (docs/adr/0088). */
export function sameCell(a: CellMark | undefined, b: CellMark | undefined): boolean {
  const passes = Math.max(a?.passes?.length ?? 0, b?.passes?.length ?? 0);
  return (
    Array.from({ length: passes }, (_, i) => i).every(i =>
      samePass(a?.passes?.[i], b?.passes?.[i])
    ) &&
    sameRecord(a?.marks, b?.marks, null) &&
    (a?.connection ?? null) === (b?.connection ?? null)
  );
}

export interface KataCellShape {
  readonly cellId: string;
  readonly passCount: number;
}

/** Bulletin du passage 1 : toutes les passes du règlement, fautes connues seulement. */
export const normalizePasses = (
  cells: readonly KataCellShape[],
  faultIds: readonly string[],
  input: readonly CellMark[]
): CellMark[] =>
  cells.map(({ cellId, passCount }) => {
    const passes = input.find(c => c.cellId === cellId)?.passes;
    return {
      cellId,
      passes: Array.from({ length: passCount }, (_, i): PassMark | null => {
        const pass = passes?.[i] ?? null;
        if (pass === null) return null;
        if (pass.missed) return { missed: true };
        const faults = faultIds.filter(id => pass.faults?.[id]);
        return { faults: Object.fromEntries(faults.map(id => [id, pass.faults![id]])) };
      }),
    };
  });

/** Bulletin du passage 2 : critères du règlement, connexion là où elle est à noter. */
export const normalizeCellMarks = (
  cells: readonly KataCellShape[],
  criterionIds: readonly string[],
  connected: readonly string[],
  input: readonly CellMark[]
): CellMark[] =>
  cells.map(({ cellId }) => {
    const cell = input.find(c => c.cellId === cellId);
    return {
      cellId,
      marks: Object.fromEntries(
        criterionIds.map((id): [string, Mark] => [id, cell?.marks?.[id] ?? null])
      ),
      ...(connected.includes(cellId) ? { connection: cell?.connection ?? null } : {}),
    };
  });
