/**
 * Places tirées en individuel (docs/adr/0046) : un tableau de classement n'est créé que si sa
 * première place est ≤ placesUpTo ; les places au-delà sont classées par tour atteint, puis
 * par rang d'entrée ; taille du principal et barrages inchangés. Même fonction à l'écran et au
 * moteur (syncConsolationBrackets, allPlacesDone).
 */
import { describe, expect, it } from 'vitest';
import type { PoolRanking } from '../../types';
import {
  allPlacesDone,
  autoFillAllPositions,
  buildCombinedResults,
  drawsPlace,
  mainTableauSize,
  planTableau,
  syncConsolationBrackets,
} from './tableauCalculations';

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

function playAllPlaces(n: number, placesUpTo?: number) {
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
  return { ranking, size, ...res };
}

describe('placesUpTo borne les tableaux de classement (ADR-0046)', () => {
  it('drawsPlace : première place ≤ borne ; sans borne, toutes', () => {
    expect(drawsPlace(5, 8)).toBe(true);
    expect(drawsPlace(9, 8)).toBe(false);
    expect(drawsPlace(129)).toBe(true);
  });

  it('32 tireurs, places tirées jusqu’à 8 : seul le tableau des places 5 à 8 est créé', () => {
    const { updatedBrackets, updatedMatches, size, ranking } = playAllPlaces(32, 8);
    expect(size).toBe(32);
    expect(updatedBrackets.map(b => b.firstPlace)).toEqual([5]);
    expect(allPlacesDone(updatedMatches, updatedBrackets, size, 8)).toBe(true);
    // Sans borne, le même état n'est pas terminé (tableaux 9-16 et 17-32 attendus)
    expect(allPlacesDone(updatedMatches, updatedBrackets, size)).toBe(false);
    const results = buildCombinedResults(updatedMatches, updatedBrackets, ranking);
    expect(results.map(r => r.rank)).toEqual(Array.from({ length: 32 }, (_, i) => i + 1));
    // Places 9-16 : perdants du tour de 16, par rang d'entrée ; 17-32 : perdants du tour de 32
    const r16Losers = updatedMatches
      .filter(m => m.round === 16 && m.winner)
      .map(m => (m.winner!.id === m.fencerA!.id ? m.fencerB! : m.fencerA!).id);
    const seed = (id: string) => Number(id.slice(1));
    const places9to16 = results.filter(r => r.rank >= 9 && r.rank <= 16).map(r => r.fencer.id);
    expect(places9to16).toEqual([...r16Losers].sort((a, b) => seed(a) - seed(b)));
    expect(results.find(r => r.rank === 9)!.eliminatedAt).toBe('Tableau de 16');
    expect(results.find(r => r.rank === 17)!.eliminatedAt).toBe('Tableau de 32');
  });

  it('32 tireurs, places jusqu’à 16 : tableaux 5-8, 9-16 et leurs sous-tableaux ; 17-32 non tirées', () => {
    const { updatedBrackets, updatedMatches, size } = playAllPlaces(32, 16);
    expect(updatedBrackets.map(b => b.firstPlace).sort((a, b) => a - b)).toEqual([5, 9, 13]);
    expect(allPlacesDone(updatedMatches, updatedBrackets, size, 16)).toBe(true);
  });

  it('sans borne : toutes les places, comme avant (rejeu à l’identique)', () => {
    const bounded = playAllPlaces(32, 256);
    const all = playAllPlaces(32);
    expect(all.updatedBrackets.map(b => b.id)).toEqual(bounded.updatedBrackets.map(b => b.id));
    expect(all.updatedBrackets.map(b => b.firstPlace).sort((a, b) => a - b)).toEqual([
      5, 9, 13, 17, 21, 25, 29,
    ]);
    expect(allPlacesDone(all.updatedMatches, all.updatedBrackets, all.size)).toBe(true);
  });

  it('27 tireurs (barrages), places jusqu’à 16 : principal de 16 et barrages inchangés, perdants des barrages 17-27', () => {
    const { updatedBrackets, updatedMatches, size, ranking } = playAllPlaces(27, 16);
    expect(size).toBe(mainTableauSize(27, true));
    expect(size).toBe(16);
    expect(updatedMatches.filter(m => m.round === 32)).toHaveLength(11);
    expect(updatedBrackets.some(b => b.sourceRound === 32)).toBe(false);
    expect(allPlacesDone(updatedMatches, updatedBrackets, size, 16)).toBe(true);
    const results = buildCombinedResults(updatedMatches, updatedBrackets, ranking);
    expect(results.map(r => r.rank)).toEqual(Array.from({ length: 27 }, (_, i) => i + 1));
    const barrageLosers = updatedMatches
      .filter(m => m.round === 32)
      .map(m => (m.winner!.id === m.fencerA!.id ? m.fencerB! : m.fencerA!).id);
    const beyond = results.filter(r => r.rank >= 17).map(r => r.fencer.id);
    const seed = (id: string) => Number(id.slice(1));
    expect(beyond).toEqual([...barrageLosers].sort((a, b) => seed(a) - seed(b)));
  });

  it('places jusqu’à 4 : aucun tableau de classement, petite finale seule', () => {
    const { updatedBrackets, updatedMatches, size, ranking } = playAllPlaces(16, 4);
    expect(updatedBrackets).toEqual([]);
    expect(updatedMatches.some(m => m.round === 3 && m.winner)).toBe(true);
    expect(allPlacesDone(updatedMatches, updatedBrackets, size, 4)).toBe(true);
    const ranks = buildCombinedResults(updatedMatches, updatedBrackets, ranking).map(r => r.rank);
    expect(ranks).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
  });

  it('syncConsolationBrackets : tour du principal fini, borne lue à la création', () => {
    const { updatedMatches, size, ranking } = playAllPlaces(16, 4);
    expect(syncConsolationBrackets(updatedMatches, [], size, ranking, 4).brackets).toEqual([]);
    const made = syncConsolationBrackets(updatedMatches, [], size, ranking, 8).brackets;
    expect(made.map(b => b.firstPlace)).toEqual([5]);
  });
});
