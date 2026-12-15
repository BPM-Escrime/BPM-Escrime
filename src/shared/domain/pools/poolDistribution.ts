/**
 * BPM - Escrime - Répartition des tireurs dans les poules (serpentin, séparations, niveaux)
 * Règles pures, extraites de shared/utils/poolCalculations.ts (#2197, docs/adr/0002).
 * Licensed under GPL-3.0
 */
import { type Fencer } from '../../types';
import { compareEntryRank } from '../fencers/entryRank';

/**
 * Distribue les tireurs dans les poules selon la méthode serpentine FIE
 * en respectant les critères de séparation (club, région, nation)
 *
 * Algorithme (FIE o.68, #2664) :
 * 1. Serpentin pur sur l'ordre d'entrée (o.68.1)
 * 2. Décalage (o.68.2) : échanges entre rangs voisins (+1, −1, +2…), têtes de poule fixes,
 *    jusqu'à répartir au mieux chaque club, région ou nation ; le moins de tireurs déplacés,
 *    puis le plus petit écart de rang
 * 3. Tirage au sort des positions dans la poule
 */
export type SeparationCriterionKey = 'byClub' | 'byRegion' | 'byNation';

/**
 * Regroupement par niveau (tournoi des rapières, #1441) : les équipes de même niveau
 * sont placées ensemble, poule après poule (tailles équilibrées). Avec `separateClubs`,
 * les clubs alternent à l'intérieur d'un niveau pour limiter les rencontres d'un même club.
 */
export function distributeFencersGroupedByLevel(
  fencers: Fencer[],
  poolCount: number,
  levelRankOf: (fencer: Fencer) => number,
  separateClubs: boolean
): Fencer[][] {
  if (!Number.isInteger(poolCount) || poolCount < 1) return [];
  const byLevel = new Map<number, Fencer[]>();
  fencers.forEach(f => {
    const lvl = levelRankOf(f);
    byLevel.set(lvl, [...(byLevel.get(lvl) ?? []), f]);
  });
  const ordered: Fencer[] = [];
  [...byLevel.keys()]
    .sort((a, b) => a - b)
    .forEach(lvl => {
      const group = byLevel.get(lvl)!;
      if (!separateClubs) {
        ordered.push(...group);
        return;
      }
      // Tourniquet par club : A1 B1 C1 A2 B2…
      const byClub = new Map<string, Fencer[]>();
      group.forEach(f => {
        const key = (f.club ?? '').trim().toLowerCase();
        byClub.set(key, [...(byClub.get(key) ?? []), f]);
      });
      const queues = [...byClub.values()].sort((a, b) => b.length - a.length);
      while (queues.some(q => q.length > 0)) {
        queues.forEach(q => {
          const f = q.shift();
          if (f) ordered.push(f);
        });
      }
    });
  const base = Math.floor(ordered.length / poolCount);
  const extra = ordered.length % poolCount;
  const pools: Fencer[][] = [];
  let cursor = 0;
  for (let i = 0; i < poolCount; i++) {
    const size = base + (i < extra ? 1 : 0);
    pools.push(ordered.slice(cursor, cursor + size));
    cursor += size;
  }
  return pools;
}

/**
 * Poules de niveau par rang (docs/adr/0080) : l'ordre reçu (entrées directes, puis classement
 * du tour précédent) est coupé en blocs de rangs consécutifs, un par poule ; la poule 1 reçoit
 * les meilleurs. Poules inégales : les plus grandes en tête. Aucune séparation club / nation.
 */
export function distributeFencersByRank(fencers: Fencer[], poolCount: number): Fencer[][] {
  if (!Number.isInteger(poolCount) || poolCount < 1) return [];
  const base = Math.floor(fencers.length / poolCount);
  const extra = fencers.length % poolCount;
  const pools: Fencer[][] = [];
  let cursor = 0;
  for (let i = 0; i < poolCount; i++) {
    const size = base + (i < extra ? 1 : 0);
    pools.push(fencers.slice(cursor, cursor + size));
    cursor += size;
  }
  return pools;
}

/**
 * Les critères sont résolus dans l'ordre : `separation`, puis `belowRanking`. Un critère n'est
 * jamais amélioré au prix d'un critère plus prioritaire.
 * @param separation critères placés avant le classement
 * @param belowRanking critères placés après le classement
 */
export function distributeFencersToPoolsSerpentine(
  fencers: Fencer[],
  poolCount: number,
  separation: SeparationCriterionKey[],
  belowRanking: SeparationCriterionKey[] = [],
  /** Tirage des positions dans la poule (FIE §3) : fourni par l'appelant (domaine pur) */
  random: () => number
): Fencer[][] {
  if (!Array.isArray(fencers))
    throw new TypeError('distributeFencersToPoolsSerpentine: fencers doit être un tableau');
  if (!Number.isInteger(poolCount) || poolCount < 1) {
    throw new RangeError(
      `distributeFencersToPoolsSerpentine: poolCount doit être un entier ≥ 1 (reçu: ${poolCount})`
    );
  }
  if (fencers.length < poolCount) {
    throw new RangeError(
      `distributeFencersToPoolsSerpentine: pas assez de tireurs (${fencers.length}) pour ${poolCount} poules`
    );
  }
  // Trier les tireurs par classement (meilleur classement = premier, non-classés = derniers ;
  // classement 0 ou négatif : non classé, #2673)
  const pending = [...fencers].sort(compareEntryRank);
  const seedOrder = [...pending];

  // Serpentin pur (FIE o.68.1), puis décalage par échanges entre rangs voisins (o.68.2)
  const home = seedOrder.map((_, i) => snakePool(i, poolCount));
  const assignment = separateBySwaps(seedOrder, home, poolCount, [...separation, ...belowRanking]);
  const pools: Fencer[][] = Array.from({ length: poolCount }, () => []);
  seedOrder.forEach((f, i) => pools[assignment[i]].push(f));

  // Tirage au sort des positions dans la poule (FIE §3)
  for (const pool of pools) {
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
  }

  return pools;
}

function criterionValue(fencer: Fencer, key: SeparationCriterionKey): string | undefined {
  const v =
    key === 'byClub' ? fencer.club : key === 'byRegion' ? fencer.region : fencer.nationality;
  return v || undefined;
}

/** Poule du serpentin pur pour le rang d'entrée `i` (0 = premier) : 1 2 3 3 2 1 1 2 3… */
function snakePool(i: number, poolCount: number): number {
  const col = i % poolCount;
  return Math.floor(i / poolCount) % 2 === 0 ? col : poolCount - 1 - col;
}

/**
 * Écart d'une valeur à la répartition FIE (o.68.2, `criteria.cpp` de BellePoule) : une valeur
 * de k tireurs sur P poules occupe au plus ⌈k/P⌉ places par poule, et au plus `k mod P` poules
 * à ce plafond, soit ⌊k/P⌋ ou ⌈k/P⌉ tireurs dans chaque poule. 0 = répartition atteinte.
 */
function spreadExcess(count: number, low: number, high: number): number {
  return Math.max(0, count - high) + Math.max(0, low - count);
}

/** Échange de deux tireurs (rangs d'entrée a et b) et son effet sur les critères */
interface Swap {
  a: number;
  b: number;
  /** Variation de l'écart total, critère par critère (ordre de priorité) */
  delta: number[];
  /** Variation du nombre de tireurs hors de leur poule de serpentin */
  moved: number;
}

/** Garde-fous de la recherche exacte (nombre d'échanges évalués, profondeur) */
const SEARCH_BUDGET = 50_000;
const SEARCH_DEPTH = 8;

/**
 * Décalage par club, région ou nation (FIE o.68.2) à partir du serpentin pur.
 * Un tireur en trop dans sa poule est échangé avec un tireur d'un rang voisin (+1, −1, +2…)
 * d'une autre poule, comme le NeoSwapper de BellePoule ; les têtes de poule ne bougent jamais.
 * Objectif, dans l'ordre : écart de chaque critère (par priorité), nombre de tireurs déplacés,
 * somme des écarts de rang des échanges. Descente gloutonne, puis recherche exacte bornée.
 * @returns poule de chaque tireur, dans l'ordre d'entrée
 */
function separateBySwaps(
  seedOrder: Fencer[],
  home: number[],
  poolCount: number,
  criteria: SeparationCriterionKey[]
): number[] {
  const n = seedOrder.length;
  const pool = [...home];
  if (criteria.length === 0 || poolCount < 2) return pool;

  // Valeurs numérotées par critère ; -1 = sans valeur (jamais en conflit)
  const values = criteria.map(key => {
    const ids = new Map<string, number>();
    return seedOrder.map(f => {
      const v = criterionValue(f, key);
      if (!v) return -1;
      if (!ids.has(v)) ids.set(v, ids.size);
      return ids.get(v)!;
    });
  });
  const counts = values.map(vals => {
    const size = Math.max(-1, ...vals) + 1;
    const table = Array.from({ length: size }, () => new Array<number>(poolCount).fill(0));
    vals.forEach((v, i) => v >= 0 && table[v][pool[i]]++);
    return table;
  });
  const bounds = counts.map(table =>
    table.map(row => {
      const k = row.reduce((s, c) => s + c, 0);
      return { low: Math.floor(k / poolCount), high: Math.ceil(k / poolCount) };
    })
  );
  const excess = (d: number, v: number, c: number) =>
    spreadExcess(c, bounds[d][v].low, bounds[d][v].high);
  const valueExcess = (d: number, v: number) =>
    counts[d][v].reduce((s, c) => s + excess(d, v, c), 0);
  const isHead = (i: number) => i < poolCount;
  const awayFrom = (i: number, p: number) => (p === home[i] ? 0 : 1);

  const apply = (a: number, b: number) => {
    const pa = pool[a];
    const pb = pool[b];
    values.forEach((vals, d) => {
      if (vals[a] >= 0) {
        counts[d][vals[a]][pa]--;
        counts[d][vals[a]][pb]++;
      }
      if (vals[b] >= 0) {
        counts[d][vals[b]][pb]--;
        counts[d][vals[b]][pa]++;
      }
    });
    pool[a] = pb;
    pool[b] = pa;
  };

  /**
   * Échange a ↔ b s'il améliore la répartition (premier critère qui change en baisse), sinon
   * undefined. Variation calculée sans allocation tant que l'échange n'est pas retenu.
   */
  const scratch = new Array<number>(criteria.length).fill(0);
  let evaluations = 0;
  const improving = (a: number, b: number): Swap | undefined => {
    evaluations++;
    const pa = pool[a];
    const pb = pool[b];
    let first = 0;
    for (let d = 0; d < criteria.length; d++) {
      const va = values[d][a];
      const vb = values[d][b];
      let s = 0;
      if (va !== vb) {
        if (va >= 0) {
          const row = counts[d][va];
          s += excess(d, va, row[pa] - 1) - excess(d, va, row[pa]);
          s += excess(d, va, row[pb] + 1) - excess(d, va, row[pb]);
        }
        if (vb >= 0) {
          const row = counts[d][vb];
          s += excess(d, vb, row[pb] - 1) - excess(d, vb, row[pb]);
          s += excess(d, vb, row[pa] + 1) - excess(d, vb, row[pa]);
        }
      }
      scratch[d] = s;
      if (first === 0) first = s;
    }
    if (first >= 0) return undefined;
    const moved = awayFrom(a, pb) - awayFrom(a, pa) + awayFrom(b, pa) - awayFrom(b, pb);
    return { a, b, delta: [...scratch], moved };
  };

  /** Tireurs en trop (hors têtes de poule), par rang d'entrée : leur valeur dépasse la répartition */
  const errorsNow = (): number[] => {
    const unbalanced = counts.map((table, d) => table.map((_, v) => valueExcess(d, v) > 0));
    const errors: number[] = [];
    for (let i = poolCount; i < n; i++) {
      const inError = values.some(
        (vals, d) =>
          vals[i] >= 0 &&
          unbalanced[d][vals[i]] &&
          counts[d][vals[i]][pool[i]] > bounds[d][vals[i]].low
      );
      if (inError) errors.push(i);
    }
    return errors;
  };

  /** Partenaire possible de e : hors tête de poule, dans une autre poule */
  const canSwap = (e: number, x: number) => x >= 0 && x < n && !isHead(x) && pool[x] !== pool[e];

  const compareVectors = (x: number[], y: number[]) => {
    for (let d = 0; d < x.length; d++) if (x[d] !== y[d]) return x[d] - y[d];
    return 0;
  };
  const gapOf = (s: Swap) => Math.abs(s.a - s.b);
  /** À écart égal, le rang suivant avant le précédent (+1 avant −1) */
  const nearer = (x: Swap, y: Swap) =>
    gapOf(x) - gapOf(y) || Number(x.b < x.a) - Number(y.b < y.a) || x.a - y.a;

  /** Tous les échanges qui améliorent la répartition (recherche exacte) */
  const improvingSwaps = (): Swap[] => {
    const errors = errorsNow();
    const isError = new Set(errors);
    const swaps: Swap[] = [];
    for (const e of errors) {
      for (let x = 0; x < n; x++) {
        // Paire déjà vue depuis l'autre tireur en trop
        if (!canSwap(e, x) || (x < e && isError.has(x))) continue;
        const swap = improving(e, x);
        if (swap) swaps.push(swap);
      }
    }
    return swaps;
  };

  /**
   * Échange glouton (NeoSwapper de BellePoule) : premier tireur en trop, par rang d'entrée, qui
   * trouve un partenaire au rang le plus proche (+1, −1, +2, −2…) ; à écart égal, le meilleur gain
   */
  const nearestSwap = (): Swap | undefined => {
    for (const e of errorsNow()) {
      for (let dist = 1; dist < n; dist++) {
        const up = canSwap(e, e + dist) ? improving(e, e + dist) : undefined;
        const down = canSwap(e, e - dist) ? improving(e, e - dist) : undefined;
        if (up && down) return compareVectors(down.delta, up.delta) < 0 ? down : up;
        if (up || down) return up ?? down;
      }
    }
    return undefined;
  };

  // 1. Descente gloutonne (borne initiale de la recherche)
  const totals = () =>
    values.map((_, d) => counts[d].reduce((s, _r, v) => s + valueExcess(d, v), 0));
  const start = totals();
  const greedy: Swap[] = [];
  for (let guard = 0; guard < n * criteria.length * 4; guard++) {
    const swap = nearestSwap();
    if (!swap) break;
    apply(swap.a, swap.b);
    greedy.push(swap);
  }
  let best = {
    excess: totals(),
    moved: pool.reduce((s, p, i) => s + awayFrom(i, p), 0),
    gap: greedy.reduce((s, sw) => s + gapOf(sw), 0),
    swaps: greedy.map(sw => [sw.a, sw.b] as const),
  };
  for (let k = greedy.length - 1; k >= 0; k--) apply(greedy[k].a, greedy[k].b);

  // 2. Recherche exacte bornée : moins de tireurs déplacés, puis écart de rang plus petit
  const path: (readonly [number, number])[] = [];
  const visited = new Map<string, number>();
  const stateKey = () =>
    pool
      .map((p, i) => (p === home[i] ? '' : `${i}:${p}`))
      .filter(Boolean)
      .join(',');
  const explore = (excessNow: number[], moved: number, gap: number) => {
    const cmp = compareVectors(excessNow, best.excess);
    if (
      cmp < 0 ||
      (cmp === 0 && (moved < best.moved || (moved === best.moved && gap < best.gap)))
    ) {
      best = { excess: [...excessNow], moved, gap, swaps: [...path] };
    }
    if (
      excessNow.every(x => x === 0) ||
      path.length >= SEARCH_DEPTH ||
      evaluations >= SEARCH_BUDGET
    )
      return;
    // Meilleure répartition déjà atteinte ailleurs : un échange corrige au plus 4 écarts par
    // critère, et déplace au moins un tireur d'un rang
    const swapsLeft = Math.max(...excessNow.map(x => Math.ceil(x / 4)));
    if (
      compareVectors(best.excess, excessNow) < 0 &&
      (moved + swapsLeft > best.moved ||
        (moved + swapsLeft === best.moved && gap + swapsLeft >= best.gap))
    )
      return;
    const key = stateKey();
    const seenGap = visited.get(key);
    if (seenGap !== undefined && seenGap <= gap) return;
    visited.set(key, gap);
    const swaps = improvingSwaps();
    swaps.sort((x, y) => x.moved - y.moved || nearer(x, y));
    for (const s of swaps) {
      if (evaluations >= SEARCH_BUDGET) return;
      apply(s.a, s.b);
      path.push([s.a, s.b]);
      explore(
        excessNow.map((x, d) => x + s.delta[d]),
        moved + s.moved,
        gap + gapOf(s)
      );
      path.pop();
      apply(s.a, s.b);
    }
  };
  // Hors de portée quand le glouton a eu besoin de plus d'échanges que la profondeur permise
  if (start.some(x => x > 0) && greedy.length <= SEARCH_DEPTH) explore(start, 0, 0);

  best.swaps.forEach(([a, b]) => apply(a, b));
  return pool;
}

/** Quota maximal d'une valeur par poule (club/région/nation), cf. NeoSwapper de BPM - Escrime */
export function separationQuota(total: number, poolCount: number): number {
  return poolCount > 0 ? Math.max(1, Math.ceil(total / poolCount)) : total;
}

/**
 * Calcule le nombre optimal de poules selon le nombre de tireurs
 */
export function calculateOptimalPoolCount(
  fencerCount: number,
  minPoolSize: number = 5,
  maxPoolSize: number = 8
): number {
  if (!Number.isFinite(fencerCount) || fencerCount < 1) {
    throw new RangeError(
      `calculateOptimalPoolCount: fencerCount doit être ≥ 1 (reçu: ${fencerCount})`
    );
  }
  if (minPoolSize < 2)
    throw new RangeError(
      `calculateOptimalPoolCount: minPoolSize doit être ≥ 2 (reçu: ${minPoolSize})`
    );
  if (maxPoolSize < minPoolSize)
    throw new RangeError(
      `calculateOptimalPoolCount: maxPoolSize (${maxPoolSize}) doit être ≥ minPoolSize (${minPoolSize})`
    );
  // Objectif: avoir des poules de taille similaire entre min et max
  for (
    let poolCount = Math.ceil(fencerCount / maxPoolSize);
    poolCount <= Math.ceil(fencerCount / minPoolSize);
    poolCount++
  ) {
    const avgSize = fencerCount / poolCount;
    if (avgSize >= minPoolSize && avgSize <= maxPoolSize) {
      return poolCount;
    }
  }

  // Fallback
  return Math.ceil(fencerCount / 6);
}
