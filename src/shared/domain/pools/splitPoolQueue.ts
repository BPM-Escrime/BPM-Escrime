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
 * Pistes d'une poule dédoublée déplacée par le tableau des pistes (docs/adr/0074 §8) : la piste
 * choisie et les N − 1 suivantes si elles sont libres, sinon la piste choisie et N − 1 pistes
 * libres quelconques (1…`stripCount`). null : pas assez de pistes libres ou piste choisie prise.
 */
export function stripsForMovedPool(
  chosen: number,
  n: number,
  stripCount: number,
  isFree: (strip: number) => boolean
): number[] | null {
  if (!isFree(chosen)) return null;
  if (n <= 1) return [chosen];
  const next = Array.from({ length: n - 1 }, (_, j) => chosen + j + 1);
  if (next.every(s => s <= stripCount && isFree(s))) return [chosen, ...next];
  const others: number[] = [];
  for (let s = 1; s <= stripCount && others.length < n - 1; s++) {
    if (s !== chosen && isFree(s)) others.push(s);
  }
  return others.length === n - 1 ? [chosen, ...others] : null;
}
