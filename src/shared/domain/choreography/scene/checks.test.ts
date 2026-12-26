/** Traversée de lame et touche masquée au public (docs/adr/0123, lot 5) */
import { describe, expect, it } from 'vitest';
import { addFighter, addSequence, emptyChoreography, emptyMove } from '../edit';
import type { Choreography } from '../choreography.types';
import { audienceEye, sceneWarnings } from './checks';

const stage = { widthCm: 800, depthCm: 600, audience: 'front' as const };
/** Duel d'estoc ; `extra` : places d'autres combattants */
const scene = (
  audience: 'front' | 'back' | 'left' | 'right' = 'front',
  extra: { xCm: number; yCm: number }[] = []
): Choreography => {
  let base = addFighter(addFighter(emptyChoreography('t')));
  extra.forEach(() => (base = addFighter(base)));
  base = addSequence(base, 'phrase');
  const places = [{ xCm: -100, yCm: 0 }, { xCm: 100, yCm: 0 }, ...extra];
  return {
    ...base,
    stage: { ...stage, audience },
    fighters: base.fighters.map((f, i) => ({
      ...f,
      start: { ...places[i], facingDeg: i === 1 ? 180 : 0 },
    })),
    sequences: [
      {
        ...base.sequences[0],
        actions: [
          {
            moves: [
              { ...emptyMove(1), rightHand: { technique: 'Estoc', zone: 'Poitrine', target: 2 } },
            ],
          },
        ],
      },
    ],
  };
};

describe('aides à la relecture', () => {
  it('duel de profil pour le public : rien', () => {
    expect(sceneWarnings(scene())).toEqual([]);
  });

  it('une lame à travers un combattant non visé est signalée avec la phrase et l’action', () => {
    // Le troisième se tient sur le trajet de la lame
    expect(sceneWarnings(scene('front', [{ xCm: 0, yCm: -20 }]))).toContainEqual({
      kind: 'crossing',
      fighter: 1,
      other: 3,
      sequence: 0,
      action: 0,
    });
  });

  it('surface balayée : une taille rapide ne saute pas par-dessus un corps', () => {
    const doc = scene('front', [{ xCm: 50, yCm: -40 }]);
    doc.fighters[2] = { ...doc.fighters[2], start: { xCm: 50, yCm: -40, facingDeg: 90 } };
    doc.sequences[0].actions[0].moves[0].rightHand.technique = 'Tranché';
    expect(sceneWarnings(doc)).toContainEqual({
      kind: 'crossing',
      fighter: 1,
      other: 3,
      sequence: 0,
      action: 0,
    });
  });

  it('chaque avertissement porte le numéro de sa propre action', () => {
    const doc = scene('front', [{ xCm: 0, yCm: -20 }]);
    const [first] = doc.sequences[0].actions;
    for (const durationMs of [0, 1000]) {
      const before = { moves: [{ ...emptyMove(1), comment: 'pause' }], durationMs };
      doc.sequences = [{ ...doc.sequences[0], actions: [before, first] }];
      const actions = sceneWarnings(doc).filter(w => w.kind === 'crossing' && w.other === 3);
      // Estoc en seconde action : jamais attribué à la première, sauf lame en garde au travers
      if (durationMs === 0) expect(actions.map(w => w.action)).toEqual([1]);
      else expect(actions.map(w => w.action)).toContain(1);
    }
  });

  it('public du côté de l’attaquant : la touche est masquée par un corps', () => {
    expect(sceneWarnings(scene('left'))).toContainEqual({
      kind: 'hidden',
      fighter: 1,
      sequence: 0,
      action: 0,
    });
  });

  it('l’œil suit le bord déclaré', () => {
    expect(audienceEye(scene('front')).y).toBeLessThan(-300);
    expect(audienceEye(scene('back')).y).toBeGreaterThan(300);
    expect(audienceEye(scene('left')).x).toBeLessThan(-400);
    expect(audienceEye(scene('right')).x).toBeGreaterThan(400);
  });
});
