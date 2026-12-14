/**
 * BPM - Escrime - Poule dédoublée sur les arènes (docs/adr/0074 §8, lot 2 de #2714) : série d'une
 * arène, tireurs en piste, match suivant. Règles pures : ni serveur, ni base.
 * Licensed under GPL-3.0
 */

interface FencerRef {
  id: string;
}

export interface SeriesBout {
  id: string;
  number?: number | null;
  fencerA?: FencerRef | null;
  fencerB?: FencerRef | null;
}

/**
 * Série d'une arène : les matchs de la poule qu'elle joue (`inSeries`, d'ordinaire la piste du
 * match), dans l'ordre des numéros. Pas d'ordre « intelligent » (docs/adr/0074 §8).
 */
export function seriesBouts<M extends SeriesBout>(
  poolMatches: ReadonlyArray<M>,
  inSeries: (m: M) => boolean
): M[] {
  return poolMatches.filter(inSeries).sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
}

/**
 * Tireurs en piste : ceux des matchs courants des autres arènes de la poule, chargés et pas
 * finis (docs/adr/0074 §8, ajout du 2026-12-14).
 */
export function fencersOnStrip(
  currentMatches: ReadonlyArray<SeriesBout | null | undefined>
): Set<string> {
  const out = new Set<string>();
  for (const m of currentMatches) {
    if (m?.fencerA?.id) out.add(m.fencerA.id);
    if (m?.fencerB?.id) out.add(m.fencerB.id);
  }
  return out;
}

export type NextSeriesBout<M> =
  | { kind: 'match'; match: M }
  /** Il reste des matchs, tous bloqués par un tireur en piste : l'arène attend */
  | { kind: 'waiting' }
  /** Série jouée */
  | { kind: 'done' };

/**
 * Match suivant d'une série : le premier match restant (`isLeft`) dont aucun tireur n'est en
 * piste ; un match bloqué attend et l'arène prend le suivant de sa série.
 */
export function nextSeriesBout<M extends SeriesBout>(
  series: ReadonlyArray<M>,
  isLeft: (m: M) => boolean,
  onStrip: ReadonlySet<string>
): NextSeriesBout<M> {
  const left = series.filter(isLeft);
  if (left.length === 0) return { kind: 'done' };
  const free = left.find(
    m => !(m.fencerA && onStrip.has(m.fencerA.id)) && !(m.fencerB && onStrip.has(m.fencerB.id))
  );
  return free ? { kind: 'match', match: free } : { kind: 'waiting' };
}

/**
 * Pistes d'une poule dédoublée déplacée par le tableau des pistes (docs/adr/0074 §8, §6) : la
 * piste choisie et les N − 1 suivantes si elles sont libres ; sinon N pistes libres dont la piste
 * choisie, consécutives quand c'est possible (la plus proche), sinon les plus proches.
 * null : piste choisie prise ou pas assez de pistes libres (1…`stripCount`).
 */
export function stripsForMovedPool(
  chosen: number,
  n: number,
  stripCount: number,
  isFree: (strip: number) => boolean
): number[] | null {
  if (!isFree(chosen)) return null;
  if (n <= 1) return [chosen];
  const window = (first: number) => Array.from({ length: n }, (_, j) => first + j);
  const allFree = (list: number[]) => list.every(s => s >= 1 && s <= stripCount && isFree(s));
  // La piste choisie en tête, puis les fenêtres qui la contiennent, de la plus proche
  for (let shift = 0; shift < n; shift++) {
    const list = window(chosen - shift);
    if (allFree(list)) return shift === 0 ? list : [chosen, ...list.filter(s => s !== chosen)];
  }
  const others = Array.from({ length: stripCount }, (_, i) => i + 1)
    .filter(s => s !== chosen && isFree(s))
    .sort((a, b) => Math.abs(a - chosen) - Math.abs(b - chosen) || a - b)
    .slice(0, n - 1);
  return others.length === n - 1 ? [chosen, ...others] : null;
}
