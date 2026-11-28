/**
 * Nombre de matchs tirés d'un tableau (simulation de formule) : petite finale, « toutes les
 * places » et borne `placesUpTo` (docs/adr/0046), exempts non comptés. Recoupé avec les
 * matchs réellement joués par le moteur : individuel (planTableau + autoFillAllPositions,
 * barrages) et équipes (planTeamBracketMatches, tableau englobant avec exempts).
 */
import { describe, expect, it } from 'vitest';
import { Weapon, type PoolRanking } from '../../types';
import { tableauMatchCount } from './tableauMatchCount';
import { autoFillAllPositions, autoFillTableauScores, planTableau } from './tableauCalculations';
import { planTeamTableau } from '../teams/teamTableau';
import { planTeamBracketMatches, type TeamBracketMatchState } from '../teams/teamClassification';
import type { TeamRow } from '../teams/team.types';

const mkRanking = (n: number): PoolRanking[] =>
  Array.from({ length: n }, (_, i) => ({
    fencer: { id: `f${i + 1}`, firstName: `F${i + 1}`, lastName: `L${i + 1}` } as never,
    rank: i + 1,
    victories: 0,
    defeats: 0,
    matchesPlayed: 0,
    touchesScored: 0,
    touchesReceived: 0,
    index: 0,
    ratio: 0,
  }));

/** Hasard rejouable (mulberry32) */
const seeded = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Individuel « toutes les places » : matchs joués par le moteur */
function playedIndividualAllPlaces(n: number, placesUpTo?: number): number {
  const ranking = mkRanking(n);
  const { size, matches } = planTableau(ranking, { playAllPositions: true, thirdPlaceMatch: true });
  const res = autoFillAllPositions(
    matches,
    [],
    15,
    size,
    ranking,
    { random: seeded(n) },
    placesUpTo
  );
  const finished = (m: { winner: unknown; isBye: boolean }) => !!m.winner && !m.isBye;
  return (
    res.updatedMatches.filter(finished).length +
    res.updatedBrackets.reduce((s, b) => s + b.matches.filter(finished).length, 0)
  );
}

/** Individuel sans « toutes les places » : principal (exempts) et petite finale éventuelle */
function playedIndividual(n: number, thirdPlace: boolean): number {
  const ranking = mkRanking(n);
  const { size, matches } = planTableau(ranking, {
    playAllPositions: false,
    thirdPlaceMatch: thirdPlace,
  });
  const res = autoFillTableauScores(matches, 15, size, seeded(n));
  const main = res.updatedMatches.filter(m => m.round !== 3 && !!m.winner && !m.isBye).length;
  const third = res.updatedMatches.some(m => m.round === 3 && m.fencerA && m.fencerB) ? 1 : 0;
  return main + third;
}

const team = (id: string): TeamRow => ({
  id,
  name: id,
  club: id,
  fencers: [1, 2, 3].map(i => ({
    fencerId: `${id}-${i}`,
    fencerLastName: 'N',
    fencerFirstName: 'P',
    teamOrder: i,
    isReserve: false,
  })),
});

/** Équipes : rencontres créées par le moteur dès que leurs équipes sont connues, puis jouées */
function playedTeams(
  n: number,
  opts: { thirdPlace?: boolean; allPlaces?: boolean; placesUpTo?: number }
): number {
  const teams = Array.from({ length: n }, (_, i) => team(`T${i + 1}`));
  const tableau = planTeamTableau(teams);
  const seeds = teams.map(t => t.id);
  const rows: (TeamBracketMatchState & { table: string })[] = [];
  const byTable = () => {
    const map = new Map<string, typeof rows>();
    for (const r of rows) map.set(r.table, [...(map.get(r.table) ?? []), r]);
    return map;
  };
  for (let guard = 0; guard < 500; guard++) {
    const plans = planTeamBracketMatches(
      'c',
      tableau,
      seeds,
      byTable(),
      teams,
      3,
      Weapon.EPEE,
      opts
    );
    for (const p of plans)
      rows.push({
        table: p.table ?? 'c',
        round: p.round,
        position: p.position,
        teamAId: p.teamAId,
        teamBId: p.teamBId,
        status: 'not_started',
        winnerId: null,
      });
    const todo = rows.filter(r => r.status !== 'finished');
    if (todo.length === 0) break;
    for (const r of todo) {
      r.status = 'finished';
      r.winnerId = Number(r.teamAId.slice(1)) < Number(r.teamBId.slice(1)) ? r.teamAId : r.teamBId;
    }
  }
  return rows.length;
}

describe('tableauMatchCount : matchs tirés (simulation, docs/adr/0046)', () => {
  it('tableau seul : entrants − 1, exempts non comptés', () => {
    expect(tableauMatchCount(16)).toBe(15);
    expect(tableauMatchCount(24)).toBe(23);
    expect(tableauMatchCount(1)).toBe(0);
    expect(tableauMatchCount(0)).toBe(0);
  });

  it('petite finale : + 1, sauf à moins de 4 (une demi-finale est un exempt)', () => {
    expect(tableauMatchCount(8, { thirdPlace: true })).toBe(8);
    expect(tableauMatchCount(4, { thirdPlace: true })).toBe(4);
    expect(tableauMatchCount(3, { thirdPlace: true })).toBe(2);
    expect(tableauMatchCount(64, { thirdPlace: true })).toBe(64);
  });

  it('toutes les places : 16 → 32 (16 × 4 / 2), 8 → 12, 4 → 4, 32 → 80', () => {
    expect(tableauMatchCount(16, { allPlaces: true })).toBe(32);
    expect(tableauMatchCount(8, { allPlaces: true })).toBe(12);
    expect(tableauMatchCount(4, { allPlaces: true })).toBe(4);
    expect(tableauMatchCount(32, { allPlaces: true })).toBe(80);
  });

  it('toutes les places bornées : 16 jusqu’à 8 → 20 (principal 15, 3e place, places 5-8)', () => {
    expect(tableauMatchCount(16, { allPlaces: true, placesUpTo: 8 })).toBe(15 + 1 + 4);
    // 16 jusqu'à 16 : toutes
    expect(tableauMatchCount(16, { allPlaces: true, placesUpTo: 16 })).toBe(32);
    // 16 jusqu'à 4 : principal et petite finale
    expect(tableauMatchCount(16, { allPlaces: true, placesUpTo: 4 })).toBe(16);
    // « toutes les places » prime sur la petite finale (forcée)
    expect(tableauMatchCount(16, { allPlaces: true, thirdPlace: true, placesUpTo: 4 })).toBe(16);
  });

  it('toutes les places avec exempts : 12 équipes jusqu’à 16 → 11 + 3e place + classements', () => {
    // Tableau de 16 : 4 exempts, 4 rencontres au premier tour, puis quarts, demies, finale.
    // Perdants du premier tour (4) : places 9-12 dans un tableau de 4 (4 matchs) ;
    // perdants des quarts (4) : places 5-8 (4 matchs) ; principal 11 + petite finale 1
    expect(tableauMatchCount(12, { allPlaces: true, placesUpTo: 16 })).toBe(11 + 1 + 4 + 4);
  });

  const COUNTS = [2, 3, 4, 5, 6, 7, 8, 9, 12, 15, 16, 17, 20, 24, 27, 31, 32, 33, 48, 63, 64, 100];
  const BOUNDS = [undefined, 4, 8, 16, 32];

  it('individuel : égal aux matchs joués par le moteur (barrages, sous-tableaux)', () => {
    for (const n of COUNTS.filter(x => x >= 4))
      for (const u of BOUNDS)
        expect(tableauMatchCount(n, { allPlaces: true, placesUpTo: u }), `${n} ≤ ${u}`).toBe(
          playedIndividualAllPlaces(n, u)
        );
    for (const n of COUNTS)
      for (const third of [false, true])
        expect(tableauMatchCount(n, { thirdPlace: third }), `${n} 3e ${third}`).toBe(
          playedIndividual(n, third)
        );
  });

  it('équipes : égal aux rencontres créées par le moteur (tableau englobant, exempts)', () => {
    for (const n of COUNTS) {
      for (const u of BOUNDS)
        expect(tableauMatchCount(n, { allPlaces: true, placesUpTo: u }), `${n} ≤ ${u}`).toBe(
          playedTeams(n, { allPlaces: true, placesUpTo: u })
        );
      for (const third of [false, true])
        expect(tableauMatchCount(n, { thirdPlace: third }), `${n} 3e ${third}`).toBe(
          playedTeams(n, { thirdPlace: third })
        );
    }
  });
});
