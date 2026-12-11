/**
 * Décalage par club dans le tirage des poules (FIE o.68.2, #2664) : serpentin pur, puis échanges
 * entre rangs voisins ; au plus ⌈k/P⌉ tireurs d'un club par poule et au plus `k mod P` poules à
 * ce plafond. Cas tirés du rejeu d'épreuves réelles, anonymisés : une lettre par club présent
 * plusieurs fois, « . » pour un club seul, dans l'ordre d'entrée.
 */
import { describe, expect, it } from 'vitest';
import {
  distributeFencersToPoolsSerpentine,
  type SeparationCriterionKey,
} from './poolDistribution';
import { FencerStatus, Gender, type Fencer } from '../../types';

const fencer = (rank: number, club: string, region?: string): Fencer => ({
  id: `r${rank}`,
  ref: rank,
  lastName: `Tireur ${rank}`,
  firstName: 'Test',
  gender: Gender.MALE,
  ranking: rank,
  club,
  region,
  nationality: 'FRA',
  status: FencerStatus.CHECKED_IN,
  createdAt: new Date(0),
  updatedAt: new Date(0),
});

/** « AB.A » → tireurs classés 1..n ; « . » = club seul */
const entrants = (clubs: string, regions = ''): Fencer[] =>
  [...clubs].map((c, i) =>
    fencer(
      i + 1,
      c === '.' ? `seul-${i + 1}` : c,
      regions[i] && regions[i] !== '.' ? regions[i] : undefined
    )
  );

/** Poule du serpentin pur pour le rang i (0 = premier) */
const snake = (i: number, p: number) => (Math.floor(i / p) % 2 === 0 ? i % p : p - 1 - (i % p));

const poolOf = (pools: Fencer[][]) => {
  const m = new Map<string, number>();
  pools.forEach((p, i) => p.forEach(f => m.set(f.id, i)));
  return m;
};

/** Tireurs hors de leur poule de serpentin */
const moved = (pools: Fencer[][], fencers: Fencer[]) => {
  const at = poolOf(pools);
  return fencers.filter((f, i) => at.get(f.id) !== snake(i, pools.length)).length;
};

/** Écart à la répartition o.68.2 : ⌊k/P⌋ ou ⌈k/P⌉ tireurs de chaque valeur par poule */
const spreadViolations = (pools: Fencer[][], pick: (f: Fencer) => string | undefined) => {
  const totals = new Map<string, number>();
  pools.flat().forEach(f => {
    const v = pick(f);
    if (v) totals.set(v, (totals.get(v) ?? 0) + 1);
  });
  let n = 0;
  totals.forEach((k, v) => {
    const low = Math.floor(k / pools.length);
    const high = Math.ceil(k / pools.length);
    pools.forEach(p => {
      const c = p.filter(f => pick(f) === v).length;
      n += Math.max(0, c - high) + Math.max(0, low - c);
    });
  });
  return n;
};

const countsOf = (pools: Fencer[][], club: string) =>
  pools.map(p => p.filter(f => f.club === club).length);

const draw = (
  fencers: Fencer[],
  poolCount: number,
  below: SeparationCriterionKey[] = ['byClub'],
  above: SeparationCriterionKey[] = []
) => distributeFencersToPoolsSerpentine(fencers, poolCount, above, below, () => 0);

/** Générateur pseudo-aléatoire déterministe (propriétés) */
const lcg = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

describe('décalage par club (o.68.2) : cas du rejeu, anonymisés', () => {
  // [cas, poules, clubs dans l'ordre d'entrée, BellePoule, plafond attendu]
  const cases: [string, number, string, number, number][] = [
    ['V1-V2 hommes (15 tireurs, 3 poules)', 3, 'AB.C.A.B.B..C..', 4, 4],
    ['M17 hommes (18 tireurs, 3 poules)', 3, 'AAAAA.....AAABB.A.', 2, 2],
    ['M11 hommes (19 tireurs, 3 poules)', 3, 'ABCABBD.ECBB.BBBCED', 6, 4],
    ['M15 hommes (22 tireurs, 4 poules)', 4, 'A.BBCDECDCBEC.EDBCC.AB', 4, 4],
  ];

  it.each(cases)(
    '%s : clubs répartis, pas plus de tireurs déplacés que prévu',
    (_, p, clubs, _bp, max) => {
      const fencers = entrants(clubs);
      const pools = draw(fencers, p);
      expect(spreadViolations(pools, f => f.club)).toBe(0);
      expect(moved(pools, fencers)).toBeLessThanOrEqual(max);
      // Têtes de poule à leur place
      const at = poolOf(pools);
      fencers.slice(0, p).forEach((f, i) => expect(at.get(f.id)).toBe(i));
    }
  );

  it('club de 5 sur 4 poules : 2, 1, 1, 1 (au plus k mod P poules au plafond)', () => {
    const pools = draw(entrants('A.BBCDECDCBEC.EDBCC.AB'), 4);
    expect(countsOf(pools, 'B').sort((x, y) => y - x)).toEqual([2, 1, 1, 1]);
  });

  it('chiffres du rejeu : 2 / 2 / 3 / 4 tireurs déplacés', () => {
    expect(cases.map(([, p, clubs]) => moved(draw(entrants(clubs), p), entrants(clubs)))).toEqual([
      2, 2, 3, 4,
    ]);
  });
});

describe('décalage par club (o.68.2) : échanges entre rangs voisins', () => {
  it('serpentin pur sans conflit : aucun tireur déplacé', () => {
    const fencers = entrants('ABCDEFGHI');
    expect(moved(draw(fencers, 3), fencers)).toBe(0);
  });

  it('un conflit : échange avec le rang suivant (+1)', () => {
    // Rangs 3 et 4 du même club dans la poule 3 : le rang 4 échange avec le rang 5
    const fencers = entrants('ABCC.....');
    const at = poolOf(draw(fencers, 3));
    expect(at.get('r4')).toBe(1);
    expect(at.get('r5')).toBe(2);
    expect(moved(draw(fencers, 3), fencers)).toBe(2);
  });

  it('deux conflits croisés : un seul échange, deux tireurs déplacés', () => {
    // 2 poules : 1 4 5 8 | 2 3 6 7 ; A = rangs 1 et 4, B = rangs 2 et 3
    const fencers = entrants('ABBA....');
    const pools = draw(fencers, 2);
    expect(moved(pools, fencers)).toBe(2);
    const at = poolOf(pools);
    expect(at.get('r3')).toBe(0);
    expect(at.get('r4')).toBe(1);
  });

  it('têtes de poule jamais déplacées, même en conflit', () => {
    const fencers = entrants('AA.......');
    const pools = draw(fencers, 3);
    const at = poolOf(pools);
    expect([at.get('r1'), at.get('r2'), at.get('r3')]).toEqual([0, 1, 2]);
  });

  it('tailles du serpentin conservées', () => {
    const fencers = entrants('AAAAABBBBBCCC..');
    // Serpentin : 1 8 9 | 2 7 10 15 | 3 6 11 14 | 4 5 12 13
    expect(draw(fencers, 4).map(p => p.length)).toEqual([3, 4, 4, 4]);
  });

  it('région après club : jamais au prix du club', () => {
    // Club : A ×3 ; région : X ×6 (2 par poule)
    const fencers = entrants('.A.A..A..', 'XXX.XX.X.');
    const pools = draw(fencers, 3, ['byClub', 'byRegion']);
    expect(spreadViolations(pools, f => f.club)).toBe(0);
    expect(spreadViolations(pools, f => f.region)).toBe(0);
  });

  it('critères avant le classement : même décalage', () => {
    const fencers = entrants('ABCC.....');
    expect(poolOf(draw(fencers, 3, [], ['byClub'])).get('r4')).toBe(1);
  });

  it('composition indépendante du tirage des positions', () => {
    const fencers = entrants('A.BBCDECDCBEC.EDBCC.AB');
    const ids = (pools: Fencer[][]) => pools.map(p => p.map(f => f.id).sort());
    const a = distributeFencersToPoolsSerpentine(fencers, 4, [], ['byClub'], lcg(1));
    const b = distributeFencersToPoolsSerpentine(fencers, 4, [], ['byClub'], lcg(99));
    expect(ids(a)).toEqual(ids(b));
  });
});

describe('décalage par club (o.68.2) : propriétés', () => {
  it('épreuves aléatoires : quotas et k mod P tenus, tailles et têtes de poule conservées', () => {
    const next = lcg(2664);
    for (let t = 0; t < 60; t++) {
      const poolCount = 2 + Math.floor(next() * 6);
      const n = poolCount * (5 + Math.floor(next() * 3)) + Math.floor(next() * poolCount);
      const clubCount = 3 + Math.floor(next() * 8);
      // Têtes de poule de clubs distincts ; les autres tirés parmi quelques clubs
      const clubs = Array.from({ length: n }, (_, i) =>
        i < poolCount ? `T${i}` : next() < 0.4 ? `c${Math.floor(next() ** 2 * clubCount)}` : `s${i}`
      );
      const fencers = clubs.map((c, i) => fencer(i + 1, c));
      const pools = draw(fencers, poolCount);
      const snakePools: Fencer[][] = Array.from({ length: poolCount }, () => []);
      fencers.forEach((f, i) => snakePools[snake(i, poolCount)].push(f));
      expect(spreadViolations(pools, f => f.club)).toBe(0);
      expect(pools.map(p => p.length)).toEqual(snakePools.map(p => p.length));
      const at = poolOf(pools);
      fencers.slice(0, poolCount).forEach((f, i) => expect(at.get(f.id)).toBe(i));
    }
  });

  it('grande épreuve (300 tireurs, 43 poules, club + région) : rapide et répartie', () => {
    const next = lcg(7);
    const fencers = Array.from({ length: 300 }, (_, i) =>
      fencer(i + 1, `c${Math.floor(next() ** 2 * 40)}`, `g${Math.floor(next() * 8)}`)
    );
    const t0 = Date.now();
    const pools = draw(fencers, 43, ['byClub', 'byRegion']);
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(spreadViolations(pools, f => f.club)).toBeLessThanOrEqual(
      spreadViolations(
        Array.from({ length: 43 }, (_, p) => fencers.filter((_, i) => snake(i, 43) === p)),
        f => f.club
      )
    );
  });
});
