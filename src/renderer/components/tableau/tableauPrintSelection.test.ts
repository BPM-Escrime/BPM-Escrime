/**
 * Feuilles des matchs de classement à l'impression du tableau (#2492)
 */
import { describe, it, expect } from 'vitest';
import type { Fencer, PoolRanking } from '../../../shared/types';
import {
  buildConsolationBracket,
  buildTableauMatches,
} from '../../../shared/domain/tableau/tableauCalculations';
import type { ConsolationBracket } from '../../../shared/domain/tableau/tableauTypes';
import {
  placementPrintGroups,
  placementRoundPlaces,
  selectPrintMatches,
} from './tableauPrintSelection';

const fencer = (n: number): Fencer => ({ id: `f${n}`, lastName: `T${n}` }) as unknown as Fencer;
const ranking = (from: number, count: number): PoolRanking[] =>
  Array.from(
    { length: count },
    (_, i) => ({ fencer: fencer(from + i), rank: from + i }) as unknown as PoolRanking
  );

describe('tableauPrintSelection (#2492)', () => {
  it('aucun tableau de classement : aucun groupe, sélection principale inchangée', () => {
    const main = buildTableauMatches(ranking(1, 8), 8, false, false);
    expect(placementPrintGroups([])).toEqual([]);
    const picked = selectPrintMatches(main, [], new Set([8]), new Set());
    expect(picked.map(p => p.match.id)).toEqual(main.filter(m => m.round === 8).map(m => m.id));
    expect(picked.every(p => p.group === undefined)).toBe(true);
  });

  it('places disputées par tour du tableau de classement', () => {
    const b = buildConsolationBracket(ranking(5, 4), 5, 8, 'main');
    expect(placementRoundPlaces(b, 4)).toEqual({ fromPlace: 5, toPlace: 8 });
    expect(placementRoundPlaces(b, 2)).toEqual({ fromPlace: 5, toPlace: 6 });
    expect(placementRoundPlaces(b, 3)).toEqual({ fromPlace: 7, toPlace: 8 });
    // Trois perdants : bornée à la 7e place réelle
    const b3 = buildConsolationBracket(ranking(5, 3), 5, 8, 'main');
    expect(placementRoundPlaces(b3, 4)).toEqual({ fromPlace: 5, toPlace: 7 });
  });

  it('seuls les tours générés et jouables donnent un groupe (pas de feuille inutile)', () => {
    // 3 perdants dans un tableau de 4 : une exemption au premier tour, tours suivants vides
    const b = buildConsolationBracket(ranking(5, 3), 5, 8, 'main');
    const groups = placementPrintGroups([b]);
    expect(groups).toEqual([
      { key: 'cons-8:4', bracketId: 'cons-8', round: 4, fromPlace: 5, toPlace: 7, count: 1 },
    ]);
  });

  it('lot : principal + classement, sans doublon, groupe porté par les matchs de classement', () => {
    const main = buildTableauMatches(ranking(1, 8), 8, false, true);
    const b58 = buildConsolationBracket(ranking(5, 4), 5, 8, 'main');
    const brackets: ConsolationBracket[] = [b58, b58];
    const groups = placementPrintGroups([b58]);
    const picked = selectPrintMatches(
      main,
      brackets,
      new Set([8]),
      new Set(groups.map(g => g.key))
    );
    const ids = picked.map(p => p.match.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter(id => id.startsWith('cons-8'))).toEqual(['cons-8-4-0', 'cons-8-4-1']);
    const placement = picked.filter(p => p.group);
    expect(placement.every(p => p.group!.fromPlace === 5 && p.group!.toPlace === 8)).toBe(true);
  });

  it('classement avec un match déjà saisi : exclu de la liste et du décompte (#2493)', () => {
    const b58 = buildConsolationBracket(ranking(5, 4), 5, 8, 'main');
    const done = b58.matches.find(m => m.id === 'cons-8-4-0')!;
    done.scoreA = 15;
    done.scoreB = 10;
    done.winner = done.fencerA;
    const pending = { excludeRecorded: true };
    expect(placementPrintGroups([b58], pending)).toEqual([
      expect.objectContaining({ key: 'cons-8:4', count: 1 }),
    ]);
    const picked = selectPrintMatches([], [b58], new Set(), new Set(['cons-8:4']), pending);
    expect(picked.map(p => p.match.id)).toEqual(['cons-8-4-1']);
    // Option éteinte : le match saisi reste proposé
    expect(placementPrintGroups([b58])[0].count).toBe(2);
    // Les deux saisis : le tour n'est plus proposé
    const other = b58.matches.find(m => m.id === 'cons-8-4-1')!;
    other.winner = other.fencerB;
    expect(placementPrintGroups([b58], pending)).toEqual([]);
  });

  it('tour de classement décoché : pas de feuille', () => {
    const b58 = buildConsolationBracket(ranking(5, 4), 5, 8, 'main');
    const picked = selectPrintMatches([], [b58], new Set(), new Set());
    expect(picked).toEqual([]);
  });
});
