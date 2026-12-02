/**
 * Rang calculé d'une équipe selon la règle de la formule (ADR-0044 amendée le 2026-11-28) :
 * `'bpm'` (absent, règle de G0), `'ffe'` (RS FFE 9.2.1 : numéros de série, trois meilleurs,
 * remplaçants compris, égalité au meilleur numéro puis tirage au sort), `'entered'` (FIE : pas
 * de rang calculé). Rangs saisis toujours devant.
 */
import { describe, expect, it } from 'vitest';
import type { TeamRow } from './team.types';
import {
  teamDrawEntries,
  teamEntryKeys,
  teamEntryRanking,
  teamEntryRankingRuleOf,
  TEAM_ENTRY_RANKING_RULES,
} from './teamEntryRanking';
import { drawTableau, mulberry32 } from '../tableau/tableauDraw';

const team = (id: string, ranking: number | null, fencers: string[], reserves: string[] = []) =>
  ({
    id,
    name: id,
    club: id,
    ranking,
    fencers: [
      ...fencers.map((fencerId, i) => ({
        fencerId,
        fencerLastName: fencerId,
        fencerFirstName: '',
        teamOrder: i + 1,
        isReserve: false,
      })),
      ...reserves.map((fencerId, i) => ({
        fencerId,
        fencerLastName: fencerId,
        fencerFirstName: '',
        teamOrder: 10 + i,
        isReserve: true,
      })),
    ],
  }) as TeamRow;

/** Classement national par tireur */
const NATIONAL: Record<string, number> = {
  a1: 1,
  a2: 5,
  a3: 9,
  b1: 2,
  b2: 3,
  b3: 40,
  br: 4, // remplaçant de B, meilleur que b3
  c1: 7,
  c2: 8,
  d1: 50,
};
const rankOf = (id: string) => NATIONAL[id] ?? null;
const ids = (teams: TeamRow[]) => teams.map(t => t.id);

describe('règle lue dans la formule', () => {
  it('absente ou inconnue : bpm ; règles bpm, ffe, entered', () => {
    expect([...TEAM_ENTRY_RANKING_RULES]).toEqual(['bpm', 'ffe', 'entered']);
    expect(teamEntryRankingRuleOf(undefined)).toBe('bpm');
    expect(teamEntryRankingRuleOf('x')).toBe('bpm');
    expect(teamEntryRankingRuleOf('ffe')).toBe('ffe');
    expect(teamEntryRankingRuleOf('entered')).toBe('entered');
  });
});

describe("'bpm' (absent) : règle de G0, rejeu identique", () => {
  it('sans règle et avec bpm : même ordre, somme des titulaires tous classés', () => {
    const teams = [
      team('C', null, ['c1', 'c2', 'x']),
      team('B', null, ['b1', 'b2', 'b3'], ['br']),
      team('A', null, ['a1', 'a2', 'a3']),
    ];
    expect(ids(teamEntryRanking(teams, 3, rankOf))).toEqual(['A', 'B', 'C']);
    expect(ids(teamEntryRanking(teams, 3, rankOf, { rule: 'bpm' }))).toEqual(['A', 'B', 'C']);
    // A : 1 + 5 + 9 = 15 ; B : 2 + 3 + 40 = 45 (remplaçant ignoré) ; C : titulaire non classé
    const keys = teamEntryKeys(teams, 3, rankOf);
    expect(keys.get('A')).toEqual({ tier: 1, key: 15 });
    expect(keys.get('B')).toEqual({ tier: 1, key: 45 });
    expect(keys.get('C')).toEqual({ tier: 2, key: null });
  });
});

describe("'ffe' (RS FFE 9.2.1) : numéros de série, trois meilleurs, remplaçants compris", () => {
  it('numéro de série tel quel ; non classé : plus grand numéro engagé + 1 ; total des trois meilleurs', () => {
    const teams = [
      team('A', null, ['a1', 'a2', 'a3']),
      team('B', null, ['b1', 'b2', 'b3'], ['br']),
      team('C', null, ['c1', 'c2', 'x']),
    ];
    const keys = teamEntryKeys(teams, 3, rankOf, 'ffe');
    // Plus grand numéro engagé : b3 (40) ; non classé x : 41
    const total = (k: number | null) => Math.floor((k ?? 0) / 1_000_000);
    expect(total(keys.get('A')!.key)).toBe(1 + 5 + 9);
    // B : remplaçant compris, les trois meilleurs : b1, b2, br (b3 écarté)
    expect(total(keys.get('B')!.key)).toBe(2 + 3 + 4);
    expect(total(keys.get('C')!.key)).toBe(7 + 8 + 41);
    for (const k of keys.values()) expect(k.tier).toBe(1);
    // Plus petit total devant : B (9), A (15), C (56)
    expect(ids(teamEntryRanking(teams, 3, rankOf, { rule: 'ffe' }))).toEqual(['B', 'A', 'C']);
  });

  it('équipe sans aucun classé : chacun au plus grand numéro engagé + 1, rang calculé quand même', () => {
    const teams = [team('A', null, ['a1', 'a2', 'a3']), team('Z', null, ['x', 'y', 'z'])];
    const keys = teamEntryKeys(teams, 3, rankOf, 'ffe');
    expect(keys.get('Z')!.tier).toBe(1);
    expect(Math.floor(keys.get('Z')!.key! / 1_000_000)).toBe(3 * 10);
  });

  it('numéro de série tel quel, pas de +1000 : 1072 compte 1072', () => {
    const r: Record<string, number> = { p1: 1072, p2: 1073, p3: 1074, q1: 1001, q2: 1500 };
    const teams = [team('P', null, ['p1', 'p2', 'p3']), team('Q', null, ['q1', 'q2', 'q3'])];
    const keys = teamEntryKeys(teams, 3, id => r[id] ?? null, 'ffe');
    const total = (id: string) => Math.floor(keys.get(id)!.key! / 1_000_000);
    expect(total('P')).toBe(1072 + 1073 + 1074);
    // q3 non classé : plus grand numéro engagé (1500) + 1
    expect(total('Q')).toBe(1001 + 1500 + 1501);
    expect(keys.get('P')!.key! % 1_000_000).toBe(1072);
  });

  it('top 64 FIE saisi à la main (936 à 999) : passe devant un classé national', () => {
    const r: Record<string, number> = { f1: 950, f2: 1100, f3: 1200, n1: 1001, n2: 1101, n3: 1201 };
    const teams = [team('N', null, ['n1', 'n2', 'n3']), team('F', null, ['f1', 'f2', 'f3'])];
    const rank = (id: string) => r[id] ?? null;
    const keys = teamEntryKeys(teams, 3, rank, 'ffe');
    expect(Math.floor(keys.get('F')!.key! / 1_000_000)).toBe(950 + 1100 + 1200);
    expect(keys.get('F')!.key! % 1_000_000).toBe(950);
    // Total F 3250 < N 3303 : F devant ; puis à total égal (3151), meilleur numéro 950 < 1001
    expect(ids(teamEntryRanking(teams, 3, rank, { rule: 'ffe' }))).toEqual(['F', 'N']);
    const tie: Record<string, number> = {
      f1: 950,
      f2: 1100,
      f3: 1101,
      n1: 1001,
      n2: 1049,
      n3: 1101,
    };
    expect(ids(teamEntryRanking(teams, 3, id => tie[id] ?? null, { rule: 'ffe' }))).toEqual([
      'F',
      'N',
    ]);
  });

  it('équipe de moins de trois tireurs : manquants comptés non classés', () => {
    const r: Record<string, number> = { s1: 1010, t1: 1020, t2: 1021, t3: 1022 };
    const teams = [team('S', null, ['s1']), team('T', null, ['t1', 't2', 't3'])];
    const keys = teamEntryKeys(teams, 3, id => r[id] ?? null, 'ffe');
    // Plus grand numéro engagé : 1022 ; S : 1010 + 1023 + 1023
    expect(Math.floor(keys.get('S')!.key! / 1_000_000)).toBe(1010 + 1023 + 1023);
    expect(Math.floor(keys.get('T')!.key! / 1_000_000)).toBe(1020 + 1021 + 1022);
  });

  it('égalité de total : l’équipe au meilleur numéro devant', () => {
    // E : 1 + 8 + 9 = 18 ; F : 2 + 7 + 9 = 18, meilleur numéro 2
    const r: Record<string, number> = { e1: 1, e2: 8, e3: 9, f1: 2, f2: 7, f3: 9 };
    const teams = [team('F', null, ['f1', 'f2', 'f3']), team('E', null, ['e1', 'e2', 'e3'])];
    expect(ids(teamEntryRanking(teams, 3, id => r[id] ?? null, { rule: 'ffe' }))).toEqual([
      'E',
      'F',
    ]);
  });

  it('égalité de total et de meilleur numéro : tirage au sort (hasard injecté) ; sans hasard, le nom', () => {
    const r: Record<string, number> = { g1: 1, g2: 8, g3: 9, h1: 1, h2: 8, h3: 9 };
    const teams = [team('H', null, ['h1', 'h2', 'h3']), team('G', null, ['g1', 'g2', 'g3'])];
    const rank = (id: string) => r[id] ?? null;
    expect(ids(teamEntryRanking(teams, 3, rank, { rule: 'ffe' }))).toEqual(['G', 'H']);
    const orders = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8])
      orders.add(
        ids(teamEntryRanking(teams, 3, rank, { rule: 'ffe', random: mulberry32(seed) })).join()
      );
    expect(orders).toEqual(new Set(['G,H', 'H,G']));
  });

  it('tableau sans poule : ex aequo FFE tirés avec la graine du tableau (ADR-0045)', () => {
    const r: Record<string, number> = { g1: 1, g2: 8, g3: 9, h1: 1, h2: 8, h3: 9, k1: 2 };
    const rank = (id: string) => r[id] ?? null;
    const teams = [
      team('K', null, ['k1', 'g2', 'g3']),
      team('H', null, ['h1', 'h2', 'h3']),
      team('G', null, ['g1', 'g2', 'g3']),
    ];
    const entries = teamDrawEntries(teams, 3, rank, 'ffe');
    expect(entries.find(e => e.id === 'G')!.entryRank).toBe(
      entries.find(e => e.id === 'H')!.entryRank
    );
    const orders = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const d = drawTableau(entries, { mode: 'strict', seed, byEntryRank: true });
      expect(new Set(d.order.slice(0, 2))).toEqual(new Set(['G', 'H']));
      expect(d.order[2]).toBe('K');
      expect(d.notes.G).toBe('tie');
      orders.add(d.order.join());
      // Même graine, même tirage
      expect(drawTableau(entries, { mode: 'strict', seed, byEntryRank: true }).order).toEqual(
        d.order
      );
    }
    expect(orders.size).toBe(2);
  });

  it('rangs saisis toujours devant les rangs calculés', () => {
    const teams = [team('A', null, ['a1', 'a2', 'a3']), team('S', 30, [])];
    expect(ids(teamEntryRanking(teams, 3, rankOf, { rule: 'ffe' }))).toEqual(['S', 'A']);
  });
});

describe("'entered' (FIE) : pas de rang calculé", () => {
  it('sans rang saisi : non classée (au nom pour l’affichage) ; rang saisi devant', () => {
    const teams = [
      team('B', null, ['b1', 'b2', 'b3']),
      team('A', null, ['a1', 'a2', 'a3']),
      team('S', 2, []),
    ];
    const keys = teamEntryKeys(teams, 3, rankOf, 'entered');
    expect(keys.get('A')).toEqual({ tier: 2, key: null });
    expect(keys.get('S')).toEqual({ tier: 0, key: 2 });
    expect(ids(teamEntryRanking(teams, 3, rankOf, { rule: 'entered' }))).toEqual(['S', 'A', 'B']);
  });

  it('tableau sans poule : équipes sans rang saisi tirées au sort', () => {
    const teams = [
      team('B', null, ['b1', 'b2', 'b3']),
      team('A', null, ['a1', 'a2', 'a3']),
      team('S', 2, []),
    ];
    const entries = teamDrawEntries(teams, 3, rankOf, 'entered');
    const orders = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const d = drawTableau(entries, { mode: 'strict', seed, byEntryRank: true });
      expect(d.order[0]).toBe('S');
      expect(d.notes.A).toBe('unranked');
      orders.add(d.order.join());
    }
    expect(orders.size).toBe(2);
  });
});
