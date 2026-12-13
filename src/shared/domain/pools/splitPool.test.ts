/**
 * Poule dédoublée (#2714, docs/adr/0074) : ordre en créneaux, piste de chaque match, arbitres
 * par série, pistes de la préparation.
 */
import { describe, expect, it } from 'vitest';
import {
  MAX_STRIPS_PER_POOL,
  consecutiveStrips,
  isSplitPool,
  maxStripsForPool,
  orderForStrips,
  parallelBoutOrder,
  poolStripsOf,
  preparedPoolStrips,
  propagateSeriesReferees,
  restripPool,
  seriesRefereeOf,
  stripOfBout,
  stripsFromMatches,
  stripsLabel,
  validStripCount,
  withPoolStrips,
} from './splitPool';

const key = ([a, b]: [number, number]) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** Créneaux de N matchs de l'ordre (le dernier peut être incomplet) */
const slotsOf = (order: Array<[number, number]>, n: number) =>
  Array.from({ length: Math.ceil(order.length / n) }, (_, i) => order.slice(i * n, i * n + n));

function pool(size: number) {
  const fencers = Array.from({ length: size }, (_, i) => ({ id: `f${i + 1}` }));
  const matches: Array<{
    id: string;
    number: number;
    fencerA: { id: string };
    fencerB: { id: string };
    strip?: number;
    referee?: { id: string };
  }> = [];
  let k = 0;
  for (let a = 0; a < size; a++)
    for (let b = a + 1; b < size; b++)
      matches.push({ id: `m${++k}`, number: k, fencerA: fencers[a], fencerB: fencers[b] });
  const out: {
    id: string;
    fencers: typeof fencers;
    matches: typeof matches;
    strip?: number;
    strips?: number[];
  } = { id: 'p1', fencers, matches };
  return out;
}

describe('pistes au plus (docs/adr/0074 §1)', () => {
  it('⌊n ÷ 2⌋, entre 1 et 4', () => {
    expect(maxStripsForPool(3)).toBe(1);
    expect(maxStripsForPool(4)).toBe(2);
    expect(maxStripsForPool(8)).toBe(4);
    expect(maxStripsForPool(16)).toBe(MAX_STRIPS_PER_POOL);
    expect(validStripCount(2, 8)).toBe(true);
    expect(validStripCount(3, 5)).toBe(false);
    expect(validStripCount(0, 8)).toBe(false);
    expect(validStripCount(1.5, 8)).toBe(false);
  });
});

describe('ordre en créneaux de N matchs sans tireur commun (docs/adr/0074 §2)', () => {
  // Jusqu'à 30 tireurs, taille maximale d'une poule du contrat : le repli glouton n'est jamais pris
  for (let n = 3; n <= 30; n++) {
    for (let strips = 1; strips <= maxStripsForPool(n); strips++) {
      it(`${n} tireurs sur ${strips} piste(s) : chaque paire une fois, créneaux sans tireur commun`, () => {
        const order = parallelBoutOrder(n, strips);
        const pairs = (n * (n - 1)) / 2;
        expect(order).toHaveLength(pairs);
        expect(new Set(order.map(key)).size).toBe(pairs);
        // Tous les créneaux, le dernier (incomplet) compris
        for (const slot of slotsOf(order, strips)) {
          const seen = slot.flat();
          expect(new Set(seen).size).toBe(seen.length);
        }
      });
    }
  }

  it('poule de 8 sur 2 pistes (cas du CD44) : 14 créneaux disjoints, jamais 3 créneaux de suite', () => {
    const slots = slotsOf(parallelBoutOrder(8, 2), 2);
    expect(slots).toHaveLength(14);
    for (let f = 1; f <= 8; f++) {
      let run = 0;
      let longest = 0;
      for (const slot of slots) {
        run = slot.flat().includes(f) ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
      expect(longest).toBeLessThanOrEqual(2);
    }
  });

  it('repos : l’attente la plus longue d’un tireur reste bornée (8 sur 2, 12 sur 3)', () => {
    for (const [n, strips, bound] of [
      [8, 2, 5],
      [12, 3, 6],
    ]) {
      const slots = slotsOf(parallelBoutOrder(n, strips), strips);
      for (let f = 1; f <= n; f++) {
        const at = slots.flatMap((slot, i) => (slot.flat().includes(f) ? [i] : []));
        const gaps = at.slice(1).map((s, i) => s - at[i]);
        expect(Math.max(...gaps)).toBeLessThanOrEqual(bound);
      }
    }
  });

  it('déterministe', () => {
    expect(parallelBoutOrder(9, 3)).toEqual(parallelBoutOrder(9, 3));
  });

  it('k-ième match sur strips[k mod N]', () => {
    expect([0, 1, 2, 3].map(k => stripOfBout(k, [4, 5]))).toEqual([4, 5, 4, 5]);
    expect(stripOfBout(0, [])).toBeUndefined();
  });
});

describe('poule tirée sur ses pistes', () => {
  it('orderForStrips : matchs de la poule dans l’ordre des créneaux', () => {
    const p = pool(6);
    const ordered = orderForStrips(
      p.fencers.map(f => f.id),
      p.matches,
      2
    );
    expect(ordered).toHaveLength(15);
    expect(new Set(ordered).size).toBe(15);
    for (let k = 0; k + 1 < 14; k += 2) {
      const ids = [ordered[k], ordered[k + 1]].flatMap(m => [m.fencerA.id, m.fencerB.id]);
      expect(new Set(ids).size).toBe(4);
    }
  });

  it('withPoolStrips : renumérote, piste de chaque match, première piste en strip', () => {
    const p = withPoolStrips(pool(8), [4, 5]);
    expect(p.strip).toBe(4);
    expect(p.strips).toEqual([4, 5]);
    expect(p.matches.map(m => m.number)).toEqual(p.matches.map((_, i) => i + 1));
    expect(p.matches.map(m => m.strip)).toEqual(p.matches.map((_, k) => (k % 2 ? 5 : 4)));
    expect(isSplitPool(p)).toBe(true);
    expect(poolStripsOf(p)).toEqual([4, 5]);
  });

  it('withPoolStrips sur une piste : poule ordinaire, ordre inchangé, pas de piste par match', () => {
    const split = withPoolStrips(pool(6), [1, 2]);
    const back = withPoolStrips(split, [3]);
    expect(back.strips).toBeUndefined();
    expect(back.strip).toBe(3);
    expect(back.matches.every(m => m.strip === undefined)).toBe(true);
    expect(isSplitPool(back)).toBe(false);
    expect(poolStripsOf(back)).toEqual([3]);
  });

  it('restripPool : même ordre, chaque match suit sa série (docs/adr/0074 §4)', () => {
    const p = withPoolStrips(pool(8), [4, 5]);
    const moved = restripPool(p, [7, 8]);
    expect(moved.matches.map(m => m.id)).toEqual(p.matches.map(m => m.id));
    expect(moved.matches.map(m => m.strip)).toEqual(p.matches.map(m => (m.strip === 4 ? 7 : 8)));
    expect(moved.strip).toBe(7);
  });
});

describe('arbitres par série (docs/adr/0074 §5)', () => {
  const a = { id: 'ra' };
  const b = { id: 'rb' };
  const c = { id: 'rc' };

  it('chaque match prend l’arbitre de sa série', () => {
    const p = withPoolStrips(pool(6), [1, 2]);
    const { matches, changes } = propagateSeriesReferees(p.matches, [1, 2], [], [a, b]);
    expect(matches.every(m => m.referee?.id === (m.strip === 1 ? 'ra' : 'rb'))).toBe(true);
    expect(changes).toHaveLength(15);
  });

  it('un choix fait à la main sur un match reste ; l’ancien arbitre de la série est remplacé', () => {
    const p = withPoolStrips(pool(6), [1, 2]);
    const first = propagateSeriesReferees(p.matches, [1, 2], [], [a, b]).matches;
    const manual = first.map((m, i) => (i === 0 ? { ...m, referee: c } : m));
    const { matches, changes } = propagateSeriesReferees(manual, [1, 2], [a, b], [b, a]);
    expect(matches[0].referee?.id).toBe('rc');
    expect(matches.slice(1).every(m => m.referee?.id === (m.strip === 1 ? 'rb' : 'ra'))).toBe(true);
    expect(changes).toHaveLength(14);
  });

  it('seriesRefereeOf : arbitre de la piste du match ; poule ordinaire : undefined', () => {
    const p = { strips: [4, 5], referees: [a, b] };
    expect(seriesRefereeOf(p, { strip: 5 })).toBe(b);
    expect(seriesRefereeOf(p, { strip: 6 })).toBeUndefined();
    expect(seriesRefereeOf({ strips: [4], referees: [a] }, { strip: 4 })).toBeUndefined();
  });
});

describe('pistes de la préparation (docs/adr/0074 §1)', () => {
  const f = (n: number) => Array.from({ length: n }, () => ({}));

  it('formule à 2 pistes : pistes consécutives, poule après poule, après les pistes choisies', () => {
    const out = preparedPoolStrips(
      [{ fencers: f(8) }, { fencers: f(8), strip: 1 }, { fencers: f(8) }],
      2,
      1
    );
    expect(out).toEqual([
      [3, 4],
      [1, 2],
      [5, 6],
    ]);
  });

  it('pistes choisies par le DT ; une seule = poule ordinaire', () => {
    const out = preparedPoolStrips(
      [{ fencers: f(8), strips: [4, 5] }, { fencers: f(8), strips: [] }, { fencers: f(8) }],
      1,
      1
    );
    expect(out).toEqual([[4, 5], undefined, undefined]);
  });

  it('poule trop petite : une piste ; à partir de stripStart', () => {
    expect(preparedPoolStrips([{ fencers: f(3) }, { fencers: f(5) }], 3, 10)).toEqual([
      undefined,
      [10, 11],
    ]);
  });

  it('libellés', () => {
    expect(consecutiveStrips(4, 3)).toEqual([4, 5, 6]);
    expect(stripsLabel([4, 5])).toBe('4-5');
    expect(stripsLabel([4, 6])).toBe('4, 6');
    expect(stripsLabel([4])).toBe('4');
  });
});

describe('pistes déduites des matchs (docs/adr/0074 §8)', () => {
  it('pistes distinctes, ordre des numéros de match', () => {
    const m = [
      { number: 3, strip: 4 },
      { number: 1, strip: 5 },
      { number: 2, strip: 4 },
      { number: 4, strip: 5 },
    ];
    expect(stripsFromMatches(m)).toEqual([5, 4]);
  });

  it('poule ordinaire ou sans piste : aucune', () => {
    expect(
      stripsFromMatches([
        { number: 1, strip: 3 },
        { number: 2, strip: 3 },
      ])
    ).toEqual([]);
    expect(stripsFromMatches([{ number: 1 }, { number: 2, strip: null }])).toEqual([]);
    expect(stripsFromMatches([])).toEqual([]);
  });
});
