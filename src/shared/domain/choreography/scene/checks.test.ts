/** Traversée de lame et touche masquée au public (docs/adr/0123, lot 5) */
import { describe, expect, it, vi } from 'vitest';
import { addFighter, addSequence, emptyChoreography, emptyMove } from '../edit';
import type { Choreography } from '../choreography.types';
import { audienceEye, sceneWarnings } from './checks';
import { sceneAt, timeline } from './scene';

vi.mock('./scene', async load => {
  const actual = await load<typeof import('./scene')>();
  return { ...actual, sceneAt: vi.fn(actual.sceneAt) };
});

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

  it('sillage : la seconde lame d’une arme double compte aussi', () => {
    // Derrière le combattant 1, hors de portée d'une lame simple
    const behind = scene('front', [{ xCm: -170, yCm: -20 }]);
    const armed = (kind: 'saber' | 'staff') => ({
      ...behind,
      fighters: behind.fighters.map((f, i) =>
        i === 0 ? { ...f, weapons: { right: kind, left: 'none' as const } } : f
      ),
    });
    const crossing = { kind: 'crossing', fighter: 1, other: 3, sequence: 0, action: 0 };
    expect(sceneWarnings(armed('saber'))).not.toContainEqual(crossing);
    expect(sceneWarnings(armed('staff'))).toContainEqual(crossing);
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

  it('une action n’est relevée que sur ses propres instants', () => {
    const doc = scene();
    const [first] = doc.sequences[0].actions;
    doc.sequences = [{ ...doc.sequences[0], actions: [first, first] }];
    const [, second] = timeline(doc);
    vi.mocked(sceneAt).mockClear();
    sceneWarnings(doc);
    const asked = vi.mocked(sceneAt).mock.calls.map(c => c[1]);
    const half = asked.length / 2;
    expect(Math.max(...asked.slice(0, half))).toBeLessThan(second.startMs);
    expect(Math.min(...asked.slice(half))).toBe(second.startMs);
  });

  it('action sans durée : ignorée si une autre suit, relevée si elle est la dernière', () => {
    const doc = scene('front', [{ xCm: 0, yCm: -20 }]);
    const [strike] = doc.sequences[0].actions;
    const still = { moves: [{ ...emptyMove(1), comment: 'pause' }], durationMs: 0 };
    const found = (actions: (typeof doc.sequences)[0]['actions']) => {
      doc.sequences = [{ ...doc.sequences[0], actions }];
      return sceneWarnings(doc)
        .filter(w => w.kind === 'crossing' && w.other === 3)
        .map(w => w.action);
    };
    expect(found([still, strike])).toEqual([1]);
    expect(found([{ ...strike, durationMs: 0 }])).toEqual([0]);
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

describe('figurants et décor (docs/adr/0123)', () => {
  it('ne comptent pas dans les avertissements, même sur le trajet de la lame', () => {
    const at = { xCm: 0, yCm: -20, facingDeg: 0 };
    const doc: Choreography = {
      ...scene(),
      assistants: [{ firstName: '', lastName: '', license: '', role: '', position: at }],
      decor: [{ label: '', xCm: 0, yCm: -20, widthCm: 100, depthCm: 100 }],
    };
    // Un combattant à la même place serait traversé
    expect(sceneWarnings(scene('front', [at]))).not.toEqual([]);
    expect(sceneWarnings(doc)).toEqual([]);
  });
});
