/** Modifications d'un document chorégraphie (docs/adr/0027) */
import { describe, expect, it } from 'vitest';
import {
  addAction,
  addFighter,
  addSequence,
  emptyChoreography,
  emptyMove,
  moveOf,
  removeFighter,
  setMove,
  shifted,
} from './edit';

describe('édition', () => {
  const two = addFighter(addFighter(emptyChoreography('x')));

  it('combattants numérotés, le premier capitaine', () => {
    expect(two.fighters.map(f => [f.id, f.captain])).toEqual([
      [1, true],
      [2, false],
    ]);
  });

  it('retirer un combattant retire ses mouvements et les cibles', () => {
    let doc = addSequence(two, 'phrase');
    let s = addAction(doc.sequences[0]);
    const m = emptyMove(1);
    s = setMove(s, 0, { ...m, rightHand: { ...m.rightHand, target: 2 } });
    s = setMove(s, 0, emptyMove(2));
    doc = { ...doc, sequences: [s] };
    const out = removeFighter(doc, 2);
    expect(out.sequences[0].actions[0].moves).toEqual([emptyMove(1)]);
    expect(doc.fighters).toHaveLength(2);
  });

  it('mouvement non saisi : vide ; saisie remplacée, pas doublée', () => {
    let s = addAction({ type: 'phrase', description: '', actions: [] });
    expect(moveOf(s, 0, 7)).toEqual(emptyMove(7));
    s = setMove(s, 0, emptyMove(7));
    s = setMove(s, 0, { ...emptyMove(7), footwork: 'Fente' });
    expect(s.actions[0].moves).toHaveLength(1);
    expect(moveOf(s, 0, 7).footwork).toBe('Fente');
  });

  it('déplacement dans une liste, bornes comprises', () => {
    expect(shifted([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(shifted([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
  });
});

describe('durée d’une action (docs/adr/0123)', () => {
  it('conservée quand on modifie un mouvement ou retire un combattant', () => {
    const sequence = {
      type: 'phrase' as const,
      description: '',
      actions: [{ moves: [emptyMove(1)], durationMs: 800 }],
    };
    expect(setMove(sequence, 0, emptyMove(2)).actions[0].durationMs).toBe(800);
    const doc = { ...emptyChoreography('t'), sequences: [sequence] };
    expect(removeFighter(doc, 1).sequences[0].actions[0].durationMs).toBe(800);
  });
});
