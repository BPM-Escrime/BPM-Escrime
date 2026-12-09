/**
 * BPM - Escrime - Choix des documents à imprimer (#2603, docs/adr/0064)
 * Saisie d'une liste de numéros (« 1-2;4-5 ») et choix par défaut selon l'avancement de
 * l'épreuve : ce qui reste à jouer et n'est pas encore imprimé à jour.
 * Règle pure.
 * Licensed under GPL-3.0
 */
import type { PrintState } from './printStatus';

/**
 * Numéros saisis : « 3 », « 1-3 », « 1-2;4-5 » (séparateurs « ; », « , » ou espace).
 * Vide : [] (tous). null : saisie invalide, ou numéro absent de `allowed`.
 */
export function parseNumberSelection(input: string, allowed?: readonly number[]): number[] | null {
  const pieces = input.split(/[;,\s]+/).filter(Boolean);
  if (pieces.length === 0) return [];
  // « 2 - 3 » : morceaux recollés autour du tiret
  const parts: string[] = [];
  for (const piece of pieces) {
    const last = parts[parts.length - 1];
    if (last !== undefined && (last.endsWith('-') || piece.startsWith('-')))
      parts[parts.length - 1] = last + piece;
    else parts.push(piece);
  }
  const out = new Set<number>();
  for (const part of parts) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!m) return null;
    const from = Number(m[1]);
    const to = m[2] === undefined ? from : Number(m[2]);
    if (from < 1 || to < from || to - from > 999) return null;
    for (let n = from; n <= to; n++) out.add(n);
  }
  const numbers = [...out].sort((a, b) => a - b);
  if (allowed && numbers.some(n => !allowed.includes(n))) return null;
  return numbers;
}

/** Numéros en plages compactes : [1, 2, 4, 5, 7] → « 1-2;4-5;7 » */
export function formatNumberSelection(numbers: readonly number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i];
    while (i + 1 < sorted.length && sorted[i + 1] === sorted[i] + 1) i++;
    parts.push(start === sorted[i] ? String(start) : `${start}-${sorted[i]}`);
  }
  return parts.join(';');
}

/** Document candidat : numéro, fini ou non, état d'impression (null : pas de suivi) */
export interface SelectableDocument {
  number: number;
  finished: boolean;
  state: PrintState | null;
}

/**
 * Choix par défaut selon l'avancement : documents à jouer encore (tous s'ils sont tous finis),
 * puis, si certains sont déjà imprimés à jour, seulement les nouveaux ou modifiés.
 * Rend [] quand le choix couvre tous les documents (« Tous »).
 */
export function defaultPrintSelection(docs: readonly SelectableDocument[]): number[] {
  const open = docs.filter(d => !d.finished);
  const pool = open.length > 0 ? open : docs;
  const pending = pool.filter(d => d.state !== 'printed');
  const chosen = pending.length > 0 ? pending : pool;
  return chosen.length === docs.length ? [] : chosen.map(d => d.number);
}

/** Match du tableau, réduit à ce que la règle lit */
export interface TableauSheetSource {
  isBye?: boolean;
  fencerA?: unknown;
  fencerB?: unknown;
  winner?: unknown;
}

/** Feuille réellement imprimée : ni exempt, ni tireur manquant (même filtre que le PDF) */
export function isRealTableauSheet(m: TableauSheetSource): boolean {
  return !m.isBye && !!m.fencerA && !!m.fencerB;
}

/** État d'un groupe de feuilles : match à tirer tant qu'il n'a pas de vainqueur */
export function sheetGroupState<M extends TableauSheetSource>(
  sheets: readonly M[],
  isPrinted: (m: M) => boolean
): SheetGroupState {
  const printed = sheets.filter(isPrinted).length;
  return {
    open: sheets.filter(m => m.winner == null).length,
    fresh: sheets.length - printed,
    printed,
  };
}

/** Groupe de feuilles (tour du tableau, tour d'un tableau de classement) */
export interface SheetGroupState {
  /** Feuilles dont le match reste à tirer */
  open: number;
  /** Feuilles nouvelles ou modifiées depuis la dernière impression */
  fresh: number;
  /** Feuilles déjà imprimées à jour */
  printed: number;
}

/**
 * Choix par défaut des feuilles de match selon l'avancement : groupes qui ont encore un match à
 * tirer (tous s'il n'y en a plus aucun, tableaux de classement compris), puis ceux qui ont une
 * feuille nouvelle ou modifiée. « Seulement les nouvelles » quand une partie est déjà imprimée.
 */
export function defaultSheetGroups<K>(groups: ReadonlyArray<readonly [K, SheetGroupState]>): {
  keys: K[];
  onlyUnprinted: boolean;
} {
  const live = groups.filter(([, g]) => g.open > 0);
  const base = live.length > 0 ? live : groups;
  const fresh = base.filter(([, g]) => g.fresh > 0);
  const chosen = fresh.length > 0 ? fresh : base;
  return {
    keys: chosen.map(([k]) => k),
    onlyUnprinted: fresh.length > 0 && groups.some(([, g]) => g.printed > 0),
  };
}
