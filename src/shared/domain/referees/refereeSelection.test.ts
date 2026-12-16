import { describe, it, expect } from 'vitest';
import {
  canSelectOnStrip,
  emptySelection,
  nextRoleOnAdd,
  resizeSelection,
  roleLabels,
  rolesOfSelection,
  selectionBlock,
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

  it('liste des principaux sans trou : pas de P sur la piste i si une piste précédente n’en a pas (ADR-0074 §5)', () => {
    // Piste 0 vide : on ne pose pas de principal sur la piste 1 ni sur la piste 2
    expect(toggleInSelection(emptySelection(3), 1, 'b')).toEqual([[], [], []]);
    expect(toggleInSelection([['a'], [], []], 2, 'c')).toEqual([['a'], [], []]);
    // Dans l'ordre : piste 0, puis piste 1
    expect(toggleInSelection([['a'], [], []], 1, 'b')).toEqual([['a'], ['b'], []]);
    // Un assistant s'ajoute sur une piste qui a déjà son principal
    expect(toggleInSelection([['a'], ['b']], 1, 'c')).toEqual([['a'], ['b', 'c']]);
    // Retirer reste possible
    expect(toggleInSelection([[], ['b']], 1, 'b')).toEqual([[], []]);
  });

  it('pistes accessibles : une piste vide ne l’est qu’après le principal de chaque piste précédente', () => {
    expect([0, 1, 2].map(i => canSelectOnStrip([['a'], [], []], i))).toEqual([true, true, false]);
    expect([0, 1, 2].map(i => canSelectOnStrip(emptySelection(3), i))).toEqual([
      true,
      false,
      false,
    ]);
    // Piste déjà garnie : toujours accessible (pour la corriger)
    expect(canSelectOnStrip([[], ['b']], 1)).toBe(true);
  });

  it('rôle du prochain arbitre ajouté : P tant qu’il n’y en a pas, A ensuite', () => {
    expect(nextRoleOnAdd([])).toBe('P');
    expect(nextRoleOnAdd(['P'])).toBe('A');
    expect(nextRoleOnAdd(['A', 'V'])).toBe('P');
    expect(nextRoleOnAdd(['P', 'A', 'V'])).toBe('A');
  });

  it('retrait sans trou : le dernier arbitre d’une piste ne part pas tant qu’une piste suivante en a (ADR-0074 §5)', () => {
    // [['a'],['b']] : cliquer « a » sur la piste 0 donnerait [[],['b']] : refusé
    expect(toggleInSelection([['a'], ['b']], 0, 'a')).toEqual([['a'], ['b']]);
    expect(selectionBlock([['a'], ['b']], 0, 'a')).toBe('holds_next');
    // Un autre arbitre de la piste : le suivant devient principal, pas de trou
    expect(toggleInSelection([['a', 'x'], ['b']], 0, 'a')).toEqual([['x'], ['b']]);
    // Dernière piste garnie : on peut la vider, puis la précédente
    expect(toggleInSelection([['a'], ['b']], 1, 'b')).toEqual([['a'], []]);
    expect(toggleInSelection([['a'], []], 0, 'a')).toEqual([[], []]);
    // Autres raisons
    expect(selectionBlock([['a'], ['b']], 1, 'a')).toBe('other_strip');
    expect(selectionBlock([[], []], 1, 'c')).toBe('needs_previous');
    expect(selectionBlock([['a'], []], 1, 'c')).toBeNull();
  });
});
