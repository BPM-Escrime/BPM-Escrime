/**
 * BPM - Escrime - Tirage manuel du tableau (#1948, G3b, docs/adr/0045 amendée le 2026-11-29)
 * Le DT tire lui-même (pile ou face, chapeau) et saisit le résultat : `manualOrder`, les
 * identifiants des qualifiés dans l'ordre tiré, l'emplacement 1 d'abord (`manualOrder[k − 1]`
 * occupe l'emplacement k de la grille). Contrôle avec les blocs du mode (`drawBlocks`) : chaque
 * qualifié reste dans sa paire ou son groupe, les rangs placés et ceux au-delà de `drawUpTo`
 * gardent leur place, les non classés et ex aequo d'entrée restent dans leur bloc. Rend les
 * emplacements comme `drawTableau`. Domaine pur : ni heure ni hasard.
 * Licensed under GPL-3.0
 */
import {
  drawBlocks,
  tableauDrawNotes,
  type TableauDrawBounds,
  type TableauDrawEntry,
  type TableauDrawMode,
  type TableauDrawResult,
} from './tableauDraw';

export interface ManualDrawOptions extends TableauDrawBounds {
  mode: TableauDrawMode;
  /** Tableau au rang d'entrée (sans poule) : ex aequo et non classés rangés par le DT */
  byEntryRank?: boolean;
}

/**
 * Bloc de la saisie manuelle : emplacements (1 à N) et qualifiés qui se les partagent, dans
 * l'ordre du placement strict. Un bloc d'un seul qualifié est un emplacement fixe.
 */
export interface ManualDrawBlock {
  emplacements: number[];
  ids: string[];
}

/** Saisie manuelle refusée (le moteur la rend en `invalid_draw`) */
export class ManualDrawError extends Error {}

export type ManualDrawCheck =
  { ok: true; result: TableauDrawResult } | { ok: false; reason: string };

const isRanked = (e: TableauDrawEntry): boolean =>
  typeof e.entryRank === 'number' && Number.isFinite(e.entryRank) && e.entryRank > 0;

const standingKey = (e: TableauDrawEntry): string =>
  isRanked(e) ? `${e.tier ?? 0}:${e.entryRank}` : 'unranked';

/**
 * Ordre d'entrée sans hasard et ex aequo d'entrée : classés par échelle puis rang (ordre reçu à
 * égalité), non classés à la suite ; `tie[p]` : numéro du groupe d'ex aequo de la position p
 * (un groupe par position hors du rang d'entrée).
 */
function canonical(
  entries: readonly TableauDrawEntry[],
  byEntryRank: boolean
): { order: TableauDrawEntry[]; tie: number[] } {
  if (!byEntryRank) return { order: [...entries], tie: entries.map((_, i) => i) };
  const order = [
    ...entries
      .map((e, i) => ({ e, i }))
      .filter(x => isRanked(x.e))
      .sort(
        (a, b) =>
          (a.e.tier ?? 0) - (b.e.tier ?? 0) ||
          (a.e.entryRank as number) - (b.e.entryRank as number) ||
          a.i - b.i
      )
      .map(x => x.e),
    ...entries.filter(e => !isRanked(e)),
  ];
  const tie: number[] = [];
  order.forEach((e, p) => {
    tie.push(p > 0 && standingKey(order[p - 1]) === standingKey(e) ? tie[p - 1] : p);
  });
  return { order, tie };
}

/** Bloc du mode de chaque position (indices 0 à n − 1) ; position hors bloc : son propre bloc */
function blockOfPositions(n: number, options: ManualDrawOptions): number[] {
  const block = Array.from({ length: n }, (_, p) => p);
  for (const b of drawBlocks(options.mode, n, { heads: options.heads, upTo: options.upTo })) {
    for (const p of b) block[p] = b[0];
  }
  return block;
}

/**
 * Blocs de la saisie manuelle (aperçu de `generateTableau` / `generateTeamTableau`, écran) :
 * blocs du mode réunis aux groupes d'ex aequo et de non classés qu'ils touchent. Couvrent les
 * emplacements 1 à N, dans l'ordre ; un bloc d'un qualifié est fixe.
 */
export function manualDrawBlocks(
  entries: readonly TableauDrawEntry[],
  options: ManualDrawOptions
): ManualDrawBlock[] {
  const { order, tie } = canonical(entries, !!options.byEntryRank);
  const block = blockOfPositions(order.length, options);
  // Union des positions d'un même bloc du mode ou d'un même groupe d'ex aequo
  const parent = order.map((_, p) => p);
  const find = (p: number): number => (parent[p] === p ? p : (parent[p] = find(parent[p])));
  const join = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb);
  };
  order.forEach((_, p) => {
    join(p, block[p]);
    join(p, tie[p]);
  });
  const byRoot = new Map<number, ManualDrawBlock>();
  order.forEach((e, p) => {
    const root = find(p);
    const b = byRoot.get(root) ?? { emplacements: [], ids: [] };
    b.emplacements.push(p + 1);
    b.ids.push(e.id);
    byRoot.set(root, b);
  });
  return [...byRoot.values()].sort((a, b) => a.emplacements[0] - b.emplacements[0]);
}

/**
 * Contrôle d'une saisie manuelle (ADR-0045 amendée le 2026-11-29) : tous les qualifiés, une
 * fois chacun ; dans chaque bloc du mode, autant de qualifiés de chaque groupe d'ex aequo que le
 * placement strict y en met (hors du rang d'entrée : chaque qualifié dans son bloc). Rend
 * l'ordre d'entrée retenu (ex aequo départagés comme la saisie les place), les emplacements
 * (`slots` = la saisie) et les mentions du PV.
 */
export function checkManualDraw(
  entries: readonly TableauDrawEntry[],
  options: ManualDrawOptions,
  manualOrder: readonly string[]
): ManualDrawCheck {
  const known = new Set(entries.map(e => e.id));
  const seen = new Set<string>();
  for (const id of manualOrder) {
    if (!known.has(id)) return { ok: false, reason: `qualifié inconnu : ${id}` };
    if (seen.has(id)) return { ok: false, reason: `qualifié répété : ${id}` };
    seen.add(id);
  }
  const missing = entries.filter(e => !seen.has(e.id)).map(e => e.id);
  if (missing.length > 0) return { ok: false, reason: `qualifié oublié : ${missing.join(', ')}` };

  const { order, tie } = canonical(entries, !!options.byEntryRank);
  const block = blockOfPositions(order.length, options);
  const tieOf = new Map(order.map((e, p) => [e.id, tie[p]]));
  // Bloc × groupe d'ex aequo : places du placement strict, puis qualifiés de la saisie
  const expected = new Map<string, number>();
  const placed = new Map<string, string[]>();
  order.forEach((_, p) => {
    const key = `${block[p]}/${tie[p]}`;
    expected.set(key, (expected.get(key) ?? 0) + 1);
  });
  manualOrder.forEach((id, q) => {
    const key = `${block[q]}/${tieOf.get(id)}`;
    placed.set(key, [...(placed.get(key) ?? []), id]);
  });
  for (const [key, ids] of placed) {
    if (ids.length > (expected.get(key) ?? 0)) {
      return { ok: false, reason: `${ids.join(', ')} hors de son bloc (emplacement)` };
    }
  }
  // Ordre d'entrée retenu : la position p reçoit le premier qualifié de son groupe placé dans
  // son bloc ; la saisie redonne alors les emplacements par permutation dans chaque bloc
  const retained = order.map((_, p) => placed.get(`${block[p]}/${tie[p]}`)!.shift()!);
  const emplacements: Record<string, number> = {};
  manualOrder.forEach((id, k) => {
    emplacements[id] = k + 1;
  });
  return {
    ok: true,
    result: {
      order: retained,
      slots: [...manualOrder],
      emplacements,
      notes: tableauDrawNotes(entries, !!options.byEntryRank),
    },
  };
}
