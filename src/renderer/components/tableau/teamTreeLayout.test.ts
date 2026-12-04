/** Mise en page de l'arbre d'équipes (#2381) : créneaux, colonnes, connecteurs */
import { describe, it, expect } from 'vitest';
import {
  TEAM_CARD_HEIGHT,
  TEAM_COL_GAP,
  TEAM_COL_WIDTH,
  TEAM_SLOT_HEIGHT,
  cardTop,
  columnLeft,
  treeBox,
  treeConnectors,
  treeRounds,
} from './teamTreeLayout';

describe('teamTreeLayout', () => {
  it('tours du premier à la finale', () => {
    expect(treeRounds(8)).toEqual([4, 2, 1]);
    expect(treeRounds(2)).toEqual([1]);
  });

  it('une carte est centrée entre ses deux cases d’origine', () => {
    const mid = (r: number, p: number) => cardTop(8, r, p) + TEAM_CARD_HEIGHT / 2;
    expect(mid(2, 0)).toBe((mid(4, 0) + mid(4, 1)) / 2);
    expect(mid(1, 0)).toBe((mid(2, 0) + mid(2, 1)) / 2);
    expect(columnLeft(8, 1)).toBe(2 * (TEAM_COL_WIDTH + TEAM_COL_GAP));
  });

  it('petite finale sous la finale, encombrement agrandi au besoin', () => {
    const box = treeBox(4, true);
    expect(box.thirdPlaceTop).toBeGreaterThan(cardTop(4, 1, 0) + TEAM_CARD_HEIGHT);
    expect(box.height).toBeGreaterThanOrEqual(box.thirdPlaceTop! + TEAM_CARD_HEIGHT);
    expect(treeBox(4, false)).toMatchObject({ height: 2 * TEAM_SLOT_HEIGHT, thirdPlaceTop: null });
  });

  it('connecteurs : un par case visible hors finale, état décidé', () => {
    const lines = treeConnectors(
      4,
      (r, p) => r === 2 && p === 0,
      () => true
    );
    expect(lines.map(l => [l.key, l.decided])).toEqual([
      ['2-0', true],
      ['2-1', false],
    ]);
    expect(
      treeConnectors(
        4,
        () => false,
        (_r, p) => p === 1
      )
    ).toHaveLength(1);
  });
});
