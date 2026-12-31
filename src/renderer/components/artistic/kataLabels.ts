/**
 * BPM - Escrime - Libellés d'un Kata (docs/adr/0125 § 6) : cellules et passages. Un règlement
 * personnalisé donne ses propres libellés de cellule.
 * Licensed under GPL-3.0
 */
type T = (key: string, params?: Record<string, string | number>) => string;

/** « Cellule 2 (F2) » : la cellule n du règlement porte la forme n (docs/adr/0089 § 3) */
export function kataCellLabel(
  t: T,
  cells: readonly { readonly id: string; readonly label?: string }[],
  cellId: string
): string {
  const i = cells.findIndex(c => c.id === cellId);
  return i < 0 ? cellId : (cells[i].label ?? `${t('artistic.cell', { n: i + 1 })} (F${i + 1})`);
}

/** Passages d'un Kata traduits ; les autres programmes gardent leur code */
export const programLabel = (t: T, program: string): string =>
  program === 'run1' || program === 'run2' ? t(`artistic.program_${program}`) : program;
