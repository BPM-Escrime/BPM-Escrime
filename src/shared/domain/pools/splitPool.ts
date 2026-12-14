/**
 * BPM - Escrime - Poule dédoublée (#2714, docs/adr/0074) : une poule tirée sur N pistes à la
 * fois. Ordre en créneaux de N matchs sans tireur commun, le k-ième match sur la piste
 * `strips[k mod N]` (série k mod N), repos équilibré. Pur, déterministe, sans hasard.
 * Licensed under GPL-3.0
 */

/** Pistes au plus par poule (formule et préparation, docs/adr/0074 §1) */
export const MAX_STRIPS_PER_POOL = 4;

/** Pistes au plus pour une poule de n tireurs : N matchs en même temps demandent 2N tireurs */
export const maxStripsForPool = (fencers: number): number =>
  Math.max(1, Math.min(MAX_STRIPS_PER_POOL, Math.floor(fencers / 2)));

/** Nombre de pistes accepté pour une poule de n tireurs (docs/adr/0074 §1) */
export const validStripCount = (strips: number, fencers: number): boolean =>
  Number.isInteger(strips) && strips >= 1 && strips <= maxStripsForPool(fencers);

/**
 * Ordre d'une poule de n tireurs (positions 1…n) sur N pistes (docs/adr/0074 §2) : suite de
 * créneaux de N matchs sans tireur commun, chaque paire une fois ; seul le dernier créneau peut
 * être incomplet (⌊paires ÷ N⌋ créneaux pleins), sans tireur commun lui aussi. Dans un créneau, les matchs se choisissent :
 * d'abord ceux dont les tireurs n'ont pas tiré au créneau précédent, puis ceux dont les tireurs
 * attendent depuis le plus longtemps, puis ceux à qui il reste le plus de matchs. Recherche en
 * profondeur dans cet ordre (retour arrière borné) ; à défaut, choix glouton. N = 1 : même règle.
 */
export function parallelBoutOrder(fencers: number, strips: number): Array<[number, number]> {
  const n = Math.max(0, Math.floor(fencers));
  const width = Math.max(1, Math.min(Math.floor(strips), Math.floor(n / 2) || 1));
  const pairs: Array<[number, number]> = [];
  for (let a = 1; a <= n; a++) for (let b = a + 1; b <= n; b++) pairs.push([a, b]);
  const fullSlots = Math.floor(pairs.length / width);
  const used = new Array<boolean>(pairs.length).fill(false);
  const last = new Array<number>(n + 1).fill(-Infinity);
  const remaining = new Array<number>(n + 1).fill(n - 1);
  const out: Array<[number, number]> = [];
  let budget = 200_000;

  const keyOf = ([a, b]: [number, number], slot: number) => [
    (last[a] === slot - 1 ? 1 : 0) + (last[b] === slot - 1 ? 1 : 0),
    -Math.min(slot - last[a], slot - last[b]),
    -(remaining[a] + remaining[b]),
    a,
    b,
  ];
  const take = (i: number, slot: number, undo: Array<[number, number, number]>) => {
    const [a, b] = pairs[i];
    undo.push([i, last[a], last[b]]);
    used[i] = true;
    last[a] = slot;
    last[b] = slot;
    remaining[a]--;
    remaining[b]--;
    out.push(pairs[i]);
  };
  const untake = (undo: Array<[number, number, number]>) => {
    const [i, la, lb] = undo.pop()!;
    const [a, b] = pairs[i];
    used[i] = false;
    last[a] = la;
    last[b] = lb;
    remaining[a]++;
    remaining[b]++;
    out.pop();
  };
  // Candidats d'un créneau, dans l'ordre de préférence
  const candidates = (slot: number, busy: ReadonlySet<number>) =>
    pairs
      .map((p, i) => ({ i, key: keyOf(p, slot) }))
      .filter(({ i }) => !used[i] && !busy.has(pairs[i][0]) && !busy.has(pairs[i][1]))
      .sort((x, y) => compare(x.key, y.key))
      .map(x => x.i);

  // Créneaux pleins, en profondeur
  const fill = (
    slot: number,
    k: number,
    busy: Set<number>,
    undo: Array<[number, number, number]>
  ): boolean => {
    // Reste (dernier créneau, incomplet) : matchs sans tireur commun, sinon retour arrière
    if (slot === fullSlots) {
      const rest = pairs.filter((_, i) => !used[i]).flat();
      return new Set(rest).size === rest.length;
    }
    if (k === width) return fill(slot + 1, 0, new Set(), undo);
    for (const i of candidates(slot, busy)) {
      if (--budget < 0) return false;
      take(i, slot, undo);
      busy.add(pairs[i][0]);
      busy.add(pairs[i][1]);
      if (fill(slot, k + 1, busy, undo)) return true;
      busy.delete(pairs[i][0]);
      busy.delete(pairs[i][1]);
      untake(undo);
    }
    return false;
  };
  if (!fill(0, 0, new Set(), [])) {
    // Repli glouton (budget épuisé, jamais atteint jusqu'à 30 tireurs) : on repart de zéro ;
    // chaque créneau est complété pour garder la piste k mod N, un tireur commun attend (§8)
    out.length = 0;
    used.fill(false);
    last.fill(-Infinity);
    remaining.fill(n - 1);
    const undo: Array<[number, number, number]> = [];
    for (let slot = 0; out.length < pairs.length; slot++) {
      const busy = new Set<number>();
      for (let k = 0; k < width; k++) {
        const i = candidates(slot, busy)[0] ?? candidates(slot, new Set())[0];
        if (i === undefined) break;
        take(i, slot, undo);
        busy.add(pairs[i][0]);
        busy.add(pairs[i][1]);
      }
    }
    return out;
  }
  // Reste (dernier créneau incomplet) : matchs restants dans l'ordre de préférence
  const busy = new Set<number>();
  for (const i of candidates(fullSlots, busy)) out.push(pairs[i]);
  return out;
}

function compare(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/** Piste du k-ième match (k = 0, 1…) d'une poule sur `strips` (docs/adr/0074 §2) */
export const stripOfBout = (k: number, strips: ReadonlyArray<number>): number | undefined =>
  strips.length > 0 ? strips[k % strips.length] : undefined;

/** Série (0…N−1) du k-ième match */
export const seriesOfBout = (k: number, strips: number): number => k % Math.max(1, strips);

interface PairLike {
  fencerA?: { id: string } | null;
  fencerB?: { id: string } | null;
}

/**
 * Matchs d'une poule remis dans l'ordre d'une poule sur N pistes (docs/adr/0074 §2) : positions
 * = ordre des tireurs de la poule. Un match qui n'est pas une paire de la poule garde sa place
 * relative, à la suite.
 */
export function orderForStrips<M extends PairLike>(
  fencerIds: ReadonlyArray<string>,
  matches: ReadonlyArray<M>,
  strips: number
): M[] {
  const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const byPair = new Map<string, M>();
  for (const m of matches)
    if (m.fencerA && m.fencerB) byPair.set(key(m.fencerA.id, m.fencerB.id), m);
  const out: M[] = [];
  for (const [a, b] of parallelBoutOrder(fencerIds.length, strips)) {
    const m = byPair.get(key(fencerIds[a - 1], fencerIds[b - 1]));
    if (m) {
      out.push(m);
      byPair.delete(key(fencerIds[a - 1], fencerIds[b - 1]));
    }
  }
  const placed = new Set(out);
  return [...out, ...matches.filter(m => !placed.has(m))];
}

interface PoolLike<M> {
  fencers: ReadonlyArray<{ id: string }>;
  matches: M[];
  strip?: number;
  strips?: number[];
}

/**
 * Poule tirée sur `strips` (docs/adr/0074 §2-3) : deux pistes ou plus → ordre en créneaux, matchs
 * renumérotés, piste de chaque match (série k mod N), `strip` = première piste ; une piste →
 * poule ordinaire (ordre inchangé, pas de piste par match). Pistes distinctes et nombre valable
 * pour la taille : à la charge de l'appelant (`validStripCount`).
 */
export function withPoolStrips<
  M extends PairLike & { number: number; strip?: number },
  P extends PoolLike<M>,
>(pool: P, strips: ReadonlyArray<number>): P {
  if (strips.length <= 1) {
    const { strips: _drop, ...rest } = pool;
    void _drop;
    return {
      ...rest,
      ...(strips[0] !== undefined ? { strip: strips[0] } : {}),
      matches: pool.matches.map(m => {
        const { strip: _s, ...m2 } = m;
        void _s;
        return m2 as M;
      }),
    } as P;
  }
  const sorted = [...pool.matches].sort((a, b) => a.number - b.number);
  const ordered = orderForStrips(
    pool.fencers.map(f => f.id),
    sorted,
    strips.length
  );
  return {
    ...pool,
    strip: strips[0],
    strips: [...strips],
    matches: ordered.map((m, k) => ({ ...m, number: k + 1, strip: stripOfBout(k, strips) })),
  };
}

/**
 * Autres pistes, même nombre (docs/adr/0074 §4) : l'ordre ne change pas, chaque match suit sa
 * série (k mod N) sur la nouvelle piste.
 */
export function restripPool<
  M extends { number: number; strip?: number },
  P extends { matches: M[]; strip?: number; strips?: number[] },
>(pool: P, strips: ReadonlyArray<number>): P {
  const sorted = [...pool.matches].sort((a, b) => a.number - b.number);
  const stripOf = new Map(sorted.map((m, k) => [m, stripOfBout(k, strips)]));
  return {
    ...pool,
    strip: strips[0],
    strips: [...strips],
    matches: pool.matches.map(m => ({ ...m, strip: stripOf.get(m) })),
  };
}

/** Pistes d'une poule : les siennes (dédoublée), sa piste, ou aucune */
export const poolStripsOf = (pool: {
  strip?: number | null;
  strips?: ReadonlyArray<number> | null;
}): number[] =>
  pool.strips && pool.strips.length > 1 ? [...pool.strips] : pool.strip ? [pool.strip] : [];

/**
 * Pistes d'une poule déduites de ses matchs (serveur distant, qui ne reçoit pas `Pool.strips`,
 * docs/adr/0074 §8) : pistes distinctes, dans l'ordre des numéros de match croissants (ordre de
 * première apparition). Moins de 2 pistes distinctes : [] (poule ordinaire).
 */
export function stripsFromMatches(
  matches: ReadonlyArray<{ strip?: number | null; number?: number | null }>
): number[] {
  const strips: number[] = [];
  const byNumber = [...matches].sort((a, b) => (a.number ?? 0) - (b.number ?? 0));
  for (const m of byNumber) {
    if (typeof m.strip === 'number' && m.strip > 0 && !strips.includes(m.strip)) {
      strips.push(m.strip);
    }
  }
  return strips.length > 1 ? strips : [];
}

/** N pistes consécutives à partir de `first` */
export const consecutiveStrips = (first: number, n: number): number[] =>
  Array.from({ length: Math.max(0, n) }, (_, j) => first + j);

/** Libellé court des pistes d'une poule : « 4 », « 4-5 », « 4, 6 » */
export const stripsLabel = (strips: ReadonlyArray<number>): string => {
  const consecutive = strips.every((s, i) => i === 0 || s === strips[i - 1] + 1);
  return consecutive && strips.length > 1
    ? `${strips[0]}-${strips[strips.length - 1]}`
    : strips.join(', ');
};

/**
 * Pistes des poules de la préparation (docs/adr/0074 §1) : celles choisies par le DT (`strips` ;
 * une seule = poule ordinaire, retour à une piste) ; sinon `perPool` pistes de la formule
 * (au plus ⌊n ÷ 2⌋) consécutives, à partir de la piste choisie (`strip`) ou des premières libres
 * à partir de `stripStart`, poule après poule. undefined : poule ordinaire.
 */
export function preparedPoolStrips(
  pools: ReadonlyArray<{
    strip?: number | null;
    strips?: ReadonlyArray<number> | null;
    fencers: ReadonlyArray<unknown>;
  }>,
  perPool: number,
  stripStart = 1
): Array<number[] | undefined> {
  const used = new Set<number>();
  const widthOf = (p: { fencers: ReadonlyArray<unknown> }) =>
    Math.min(Math.floor(perPool), maxStripsForPool(p.fencers.length));
  // Pistes choisies d'abord (toutes prises), puis les premières libres pour les autres
  const chosen = pools.map(p => {
    if (p.strips) {
      p.strips.forEach(s => used.add(s));
      return p.strips.length > 1 ? [...p.strips] : null;
    }
    if (p.strip) {
      const n = widthOf(p);
      const list = consecutiveStrips(p.strip, Math.max(1, n));
      list.forEach(s => used.add(s));
      return n > 1 ? list : null;
    }
    return undefined;
  });
  let cursor = stripStart;
  return pools.map((p, i) => {
    const own = chosen[i];
    if (own !== undefined) return own ?? undefined;
    const n = widthOf(p);
    if (n <= 1) return undefined;
    while (consecutiveStrips(cursor, n).some(s => used.has(s))) cursor++;
    const list = consecutiveStrips(cursor, n);
    list.forEach(s => used.add(s));
    cursor += n;
    return list;
  });
}

/**
 * Pistes du tirage du moteur (docs/adr/0074 §1) : une piste par poule en boucle sur les
 * `stripCount` pistes (aucune s'il n'y en a pas) ; `perPool` > 1 : pistes consécutives, poule
 * après poule, en boucle (au-delà quand il y en a moins que de pistes par poule) ; une poule trop
 * petite en prend moins (2 tireurs par piste).
 */
export function drawPoolStrips<
  M extends PairLike & { number: number; strip?: number },
  P extends PoolLike<M>,
>(pools: ReadonlyArray<P>, perPool: number, stripCount: number): P[] {
  if (perPool <= 1)
    return pools.map((p, i) => (stripCount > 0 ? { ...p, strip: (i % stripCount) + 1 } : p));
  let cursor = 0;
  return pools.map(p => {
    const n = Math.min(perPool, maxStripsForPool(p.fencers.length));
    const list = consecutiveStrips(cursor, n).map(s =>
      stripCount >= n ? (s % stripCount) + 1 : s + 1
    );
    cursor += n;
    return n > 1 ? withPoolStrips(p, list) : { ...p, strip: list[0] };
  });
}

/** Poule dédoublée : deux pistes ou plus */
export const isSplitPool = (pool: { strips?: ReadonlyArray<number> | null }): boolean =>
  !!pool.strips && pool.strips.length > 1;

/**
 * Arbitres d'une poule dédoublée (docs/adr/0074 §5) : `referees[i]` arbitre la série i (piste
 * `strips[i]`) ; chaque match prend l'arbitre de sa série s'il n'en avait pas ou portait l'ancien
 * arbitre de sa série ; un choix fait à la main sur un match reste. `changes` : matchs à
 * réécrire en base.
 */
export function propagateSeriesReferees<
  R extends { id: string },
  M extends { id: string; strip?: number; referee?: R },
>(
  matches: ReadonlyArray<M>,
  strips: ReadonlyArray<number>,
  previous: ReadonlyArray<R | undefined>,
  referees: ReadonlyArray<R | undefined>
): { matches: M[]; changes: Array<{ matchId: string; refereeId: string | null }> } {
  const changes: Array<{ matchId: string; refereeId: string | null }> = [];
  const next = matches.map(m => {
    const series = m.strip !== undefined ? strips.indexOf(m.strip) : -1;
    if (series < 0) return m;
    const current = m.referee?.id;
    const target = referees[series];
    if (current && current !== previous[series]?.id) return m;
    if (current === target?.id) return m;
    changes.push({ matchId: m.id, refereeId: target?.id ?? null });
    return { ...m, referee: target };
  });
  return { matches: next, changes };
}

/** Arbitre de la série d'un match d'une poule dédoublée ; undefined : poule ordinaire */
export const seriesRefereeOf = <R>(
  pool: { strips?: ReadonlyArray<number> | null; referees?: ReadonlyArray<R> },
  match: { strip?: number }
): R | undefined => {
  if (!isSplitPool(pool) || match.strip === undefined) return undefined;
  const i = pool.strips!.indexOf(match.strip);
  return i >= 0 ? pool.referees?.[i] : undefined;
};
