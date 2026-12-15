/**
 * BPM - Escrime - Abandon pendant un tour de poules d'un tireur issu d'une phase antérieure
 * (docs/adr/0083 ; RS FFE 2025-2026, fleuret 19.2.1 et 23.2, épée 19.2, 23.2 et 27.2 : « classé
 * à la dernière place du classement de l'épreuve nationale »). Le tour porte le réglage
 * `abandonLast` ; ses tireurs concernés sont placés, au classement final, juste après le dernier
 * autre tireur entré dans la phase, devant les éliminés des phases d'avant. Domaine pur.
 * Licensed under GPL-3.0
 */
import { FencerStatus, type Fencer, type Pool, type PoolRanking } from '../../types';
import type { FormulaV2 } from '../formula/formulaV2';
import type { TableauStageRecord } from '../tableau/tableauStage';

/** Tireurs d'un tour `abandonLast` et tireurs concernés à placer en dernier, dans l'ordre */
export interface AbandonLastPlacement {
  /** Tireurs placés dans les poules du tour (concernés compris) */
  phaseIds: ReadonlySet<string>;
  /** Tireurs concernés, dans l'ordre d'entrée du tour */
  lastIds: readonly string[];
}

/** Rang d'entrée du tour (porté par le tireur de la poule) ; non classé : Infinity */
const entryRankOf = (f: Pick<Fencer, 'ranking'>): number =>
  typeof f.ranking === 'number' && Number.isFinite(f.ranking) && f.ranking > 0
    ? f.ranking
    : Infinity;

const poolFencerIds = (pools: readonly Pool[] | undefined): string[] =>
  (pools ?? []).flatMap(p => p.fencers.map(f => f.id));

/**
 * Tireurs concernés, tour par tour (docs/adr/0083) : tour de poules de la formule à
 * `abandonLast`, tireur de ses poules qui a joué une phase antérieure (tour de poules ou tableau
 * arrêté clos), retiré pour abandon dans ce tour (statut de la poule `ABANDONED`, posé par le
 * retrait en poule seulement), toujours abandon (statut courant) et hors motif DNS (médical à
 * l'appel, aucun match commencé). `rounds[r - 1]` : poules du tour r ; `stages` : tableaux
 * arrêtés clos, dans l'ordre. Ordre : rang d'entrée du tour (classement de la phase d'avant).
 */
export function abandonLastPlacements(input: {
  formula: FormulaV2 | undefined;
  rounds: readonly (readonly Pool[])[];
  stages: readonly TableauStageRecord[];
  fencers: readonly Fencer[];
}): AbandonLastPlacement[] {
  const f = input.formula;
  if (!f?.phases.some(p => p.kind === 'pool' && p.abandonLast === true)) return [];
  const live = new Map(input.fencers.map(x => [x.id, x]));
  const out: AbandonLastPlacement[] = [];
  let round = 0;
  let tableaux = 0;
  for (const phase of f.phases) {
    if (phase.kind === 'tableau') tableaux++;
    if (phase.kind !== 'pool') continue;
    round++;
    if (phase.abandonLast !== true) continue;
    const pools = input.rounds[round - 1];
    if (!pools?.length) continue;
    const earlier = new Set<string>();
    for (let r = 0; r < round - 1; r++)
      for (const id of poolFencerIds(input.rounds[r])) earlier.add(id);
    for (const stage of input.stages.slice(0, tableaux))
      for (const m of stage.matches)
        for (const x of [m.fencerA?.id, m.fencerB?.id]) if (x) earlier.add(x);
    const phaseIds = new Set(poolFencerIds(pools));
    const seen = new Set<string>();
    const concerned = pools
      .flatMap(p => p.fencers)
      .filter(x => {
        if (seen.has(x.id)) return false;
        seen.add(x.id);
        const now = live.get(x.id);
        return (
          x.status === FencerStatus.ABANDONED &&
          now?.status === FencerStatus.ABANDONED &&
          now.exclusionReason !== 'dns' &&
          earlier.has(x.id)
        );
      });
    if (concerned.length === 0) continue;
    const order = concerned.map((x, i) => ({ id: x.id, rank: entryRankOf(x), i }));
    order.sort((a, b) => a.rank - b.rank || a.i - b.i);
    out.push({ phaseIds, lastIds: order.map(x => x.id) });
  }
  return out;
}

/**
 * Classement final de l'origine avec les tireurs concernés placés en dernier de leur phase
 * (docs/adr/0083) : retirés de leur place, insérés juste après le dernier autre tireur du tour,
 * dans l'ordre donné, une place chacun. Rangs renumérotés : les égalités entre deux lignes
 * voisines non déplacées sont gardées. Sans placement : classement inchangé.
 */
export function placeAbandonLast(
  ranking: readonly PoolRanking[],
  placements: readonly AbandonLastPlacement[]
): PoolRanking[] {
  let rows: Array<{ row: PoolRanking; moved: boolean }> = ranking.map(row => ({
    row,
    moved: false,
  }));
  let changed = false;
  for (const { phaseIds, lastIds } of placements) {
    const last = new Set(lastIds);
    const byId = new Map(
      rows.filter(r => last.has(r.row.fencer.id)).map(r => [r.row.fencer.id, r])
    );
    if (byId.size === 0) continue;
    changed = true;
    const rest = rows.filter(r => !last.has(r.row.fencer.id));
    let at = 0;
    rest.forEach((r, i) => {
      if (phaseIds.has(r.row.fencer.id)) at = i + 1;
    });
    const moved = lastIds
      .map(id => byId.get(id))
      .filter((r): r is { row: PoolRanking; moved: boolean } => !!r)
      .map(r => ({ row: r.row, moved: true }));
    rows = [...rest.slice(0, at), ...moved, ...rest.slice(at)];
  }
  if (!changed) return [...ranking];
  const result: PoolRanking[] = [];
  rows.forEach(({ row, moved }, i) => {
    const prev = rows[i - 1];
    const tied = !!prev && !moved && !prev.moved && prev.row.rank === row.rank;
    result.push({ ...row, rank: tied ? result[i - 1].rank : i + 1 });
  });
  return result;
}
