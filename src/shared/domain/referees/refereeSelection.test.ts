import { describe, it, expect } from 'vitest';
import {
  emptySelection,
  resizeSelection,
  roleLabels,
  rolesOfSelection,
  selectionOfRoles,
  stripOfReferee,
  toggleInSelection,
} from './refereeSelection';

describe('refereeSelection (docs/adr/0084 §1)', () => {
  it('le premier choisi est P, les suivants A, dans l’ordre', () => {
    expect(rolesOfSelection([['a', 'b', 'c']])).toEqual([
      { refereeId: 'a', role: 'P', strip: 0 },
      { refereeId: 'b', role: 'A', strip: 0 },
      { refereeId: 'c', role: 'A', strip: 0 },
    ]);
  });

  it('poule dédoublée : sur chaque piste, son P puis ses A', () => {
    expect(
      rolesOfSelection([
        ['a', 'b'],
        ['c', 'd', 'e'],
      ])
    ).toEqual([
      { refereeId: 'a', role: 'P', strip: 0 },
      { refereeId: 'b', role: 'A', strip: 0 },
      { refereeId: 'c', role: 'P', strip: 1 },
      { refereeId: 'd', role: 'A', strip: 1 },
      { refereeId: 'e', role: 'A', strip: 1 },
    ]);
  });

  it('un clic ajoute en dernier, un second clic retire', () => {
    let s = emptySelection(1);
    s = toggleInSelection(s, 0, 'a');
    s = toggleInSelection(s, 0, 'b');
    expect(s).toEqual([['a', 'b']]);
    expect(toggleInSelection(s, 0, 'a')).toEqual([['b']]);
  });

  it('un arbitre déjà sur une autre piste n’est pas déplacé', () => {
    const s = [['a'], []];
    expect(toggleInSelection(s, 1, 'a')).toBe(s);
    expect(stripOfReferee(s, 'a')).toBe(0);
    expect(stripOfReferee(s, 'z')).toBeNull();
  });

  it('sélection relue depuis des rôles, par piste', () => {
    expect(
      selectionOfRoles(
        [
          { refereeId: 'a', strip: 0 },
          { refereeId: 'c', strip: 1 },
          { refereeId: 'b', strip: 0 },
        ],
        2
      )
    ).toEqual([['a', 'b'], ['c']]);
  });

  it('changement du nombre de pistes : à une piste tous restent, à plusieurs les pistes en trop partent', () => {
    expect(resizeSelection([['a'], ['b', 'c']], 1)).toEqual([['a', 'b', 'c']]);
    expect(resizeSelection([['a', 'b']], 2)).toEqual([['a', 'b'], []]);
    expect(resizeSelection([['a'], ['b'], ['c']], 2)).toEqual([['a'], ['b']]);
  });

  it('libellés : P, A1, A2 ; assistants numérotés par piste', () => {
    expect(
      roleLabels([
        { role: 'P', strip: 0 },
        { role: 'A', strip: 0 },
        { role: 'A', strip: 0 },
        { role: 'P', strip: 1 },
        { role: 'A', strip: 1 },
        { role: 'V' },
      ])
    ).toEqual(['P', 'A1', 'A2', 'P', 'A1', 'V']);
  });
});
