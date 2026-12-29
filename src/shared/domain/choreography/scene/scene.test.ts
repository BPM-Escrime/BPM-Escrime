/** Moteur de la scène (docs/adr/0123, lot 2) : repère, déplacements, origine des poses */
import { describe, expect, it } from 'vitest';
import { addAction, addFighter, addSequence, emptyChoreography, emptyMove, setMove } from '../edit';
import type { Choreography, ChoreographyMove } from '../choreography.types';
import { ASL_FOOTWORK, FFE_FOOTWORK } from '../vocabulary';
import { footworkGesture } from './footwork';
import { distance, fromBody, lerpAngle, reachableStride, solveJoint, vec } from './geometry';
import { bubbleLines } from './bubble';
import { legReach, sceneAt, sceneDuration, startPosition, timeline } from './scene';

const duel = (...actions: ChoreographyMove[][]): Choreography => {
  const base = addSequence(addFighter(addFighter(emptyChoreography('t'))), 'phrase');
  return {
    ...base,
    sequences: [{ ...base.sequences[0], actions: actions.map(moves => ({ moves })) }],
  };
};
const walk = (footwork: string, extra: Partial<ChoreographyMove> = {}): ChoreographyMove => ({
  ...emptyMove(1),
  footwork,
  ...extra,
});

describe('repère', () => {
  it('x à droite, y au fond, angle 0 vers +x, sens direct', () => {
    expect(fromBody(0, 0, 0, 10, 0, 0)).toMatchObject({ x: 10, y: 0 });
    const north = fromBody(0, 0, 90, 10, 0, 0);
    expect(north.x).toBeCloseTo(0);
    expect(north.y).toBeCloseTo(10);
    expect(fromBody(0, 0, 0, 0, 10, 0).y).toBeCloseTo(10);
    expect(lerpAngle(350, 10, 0.5)).toBe(0);
  });

  it('deux combattants face à face de part et d’autre du centre', () => {
    const doc = duel();
    expect(startPosition(doc, 0)).toEqual({ xCm: -150, yCm: 0, facingDeg: 0 });
    expect(startPosition(doc, 1)).toEqual({ xCm: 150, yCm: 0, facingDeg: 180 });
  });

  it('coude et genou à longueur de segment ; hors de portée, membre tendu', () => {
    const root = vec(0, 0, 100);
    const joint = solveJoint(root, vec(40, 0, 100), 30, 28, vec(0, 0, -1));
    expect(distance(root, joint)).toBeCloseTo(30);
    expect(distance(joint, vec(40, 0, 100))).toBeCloseTo(28);
    expect(solveJoint(root, vec(500, 0, 100), 30, 28, vec(0, 0, -1)).z).toBeCloseTo(100, 1);
  });
});

describe('table des déplacements', () => {
  it('couvre tous les libellés ASL, en 2 à 12 temps de 0 à 1', () => {
    for (const label of [...ASL_FOOTWORK, ...FFE_FOOTWORK]) {
      const gesture = footworkGesture(label);
      expect(gesture, label).toBeDefined();
      expect(gesture!.keys.length).toBeGreaterThanOrEqual(2);
      expect(gesture!.keys.length).toBeLessThanOrEqual(12);
      expect([gesture!.keys[0].at, gesture!.keys[gesture!.keys.length - 1].at]).toEqual([0, 1]);
    }
  });
});

describe('portée et origine', () => {
  it('aucun déplacement ASL ne dépasse la jambe ; au-delà, l’écart est ramené à la limite', () => {
    for (const label of [...ASL_FOOTWORK, ...FFE_FOOTWORK]) {
      for (let ms = 0; ms <= 1000; ms += 100) {
        const [pose] = sceneAt(duel([walk(label)]), ms);
        const s = pose.skeleton;
        expect(pose.limited, label).toBeUndefined();
        expect(distance(s.rightHip, s.rightFoot), label).toBeLessThanOrEqual(92.01);
      }
    }
    expect(reachableStride(200, 85, 92)).toBeCloseTo(2 * Math.sqrt(92 * 92 - 85 * 85));
    expect(reachableStride(30, 85, 92)).toBe(30);
    expect(legReach(0, 60)).toEqual({ height: 85, stride: 60, limited: false });
    expect(legReach(-70, 20)).toEqual({ height: 20, stride: 20, limited: true });
    expect(legReach(0, 200).limited).toBe(true);
  });

  it('paramètres : côté, sens, amplitude et hauteur règlent le geste du libellé', () => {
    const lunge = footworkGesture('Fente')!;
    const half = footworkGesture('Demi fente')!;
    expect([lunge.id, half.id]).toEqual(['lunge', 'lunge']);
    expect(lunge.params).toMatchObject({ amplitude: 35, height: -20, side: 0, sense: 0 });
    expect(half.params.amplitude).toBeLessThan(lunge.params.amplitude);
    expect(footworkGesture('Contre Volte avant')!.params.sense).toBe(-360);
    expect(footworkGesture('Esquive latérale')!.params.side).toBe(60);
  });

  it('départ écrit : écrit, et le reste tant que le combattant ne bouge pas', () => {
    const doc = duel([], [walk('Fente', { position: { xCm: 0, yCm: 0, facingDeg: 0 } })], []);
    doc.fighters[0] = { ...doc.fighters[0], start: { xCm: -200, yCm: 50, facingDeg: 90 } };
    for (const ms of [0, 1500, 2500]) expect(sceneAt(doc, ms)[0].origin).toBe('written');
    expect(sceneAt(doc, 0)[0].at).toEqual({ xCm: -200, yCm: 50, facingDeg: 90 });
  });
});

describe('sceneAt', () => {
  it('temps : durée écrite, sinon une seconde ; pause et début de phrase respectés', () => {
    const doc = duel([], []);
    doc.sequences[0] = {
      ...doc.sequences[0],
      startMs: 500,
      actions: [{ moves: [], durationMs: 200 }, { moves: [] }],
    };
    expect(timeline(doc).map(s => [s.startMs, s.durationMs])).toEqual([
      [500, 200],
      [700, 1000],
    ]);
    expect(sceneDuration(doc)).toBe(1700);
    const paused = { ...doc, sequences: [{ ...doc.sequences[0], pauseMs: 300 }, doc.sequences[0]] };
    expect(timeline(paused)[2].startMs).toBe(2000);
  });

  it('les déplacements se cumulent et le même instant donne les mêmes points', () => {
    const doc = duel([walk('Grande avancée')], [walk('Glissement arrière')]);
    expect(sceneAt(doc, 500)[0].at.xCm).toBeCloseTo(-75);
    expect(sceneAt(doc, 2000)[0].at.xCm).toBeCloseTo(-35);
    expect(sceneAt(doc, 500)).toEqual(sceneAt(doc, 500));
    expect(sceneAt(doc, 500)[0].origin).toBe('deduced');
  });

  it('le déplacement suit l’orientation, et le geste fait tourner le corps', () => {
    const doc = duel([walk('Grande avancée')]);
    doc.fighters[0] = { ...doc.fighters[0], start: { xCm: 0, yCm: 0, facingDeg: 90 } };
    const [pose] = sceneAt(doc, 1000);
    expect(pose.at.xCm).toBeCloseTo(0);
    expect(pose.at.yCm).toBeCloseTo(150);
    expect(sceneAt(duel([walk('Volte')]), 500)[0].at.facingDeg).toBe(180);
    expect(sceneAt(duel([walk('Inquartata')]), 500)[0].at.facingDeg).toBe(90);
  });

  it('interpole entre les temps d’un geste', () => {
    const doc = duel([walk('Grande avancée')]);
    for (const [ms, x] of [
      [250, -112.5],
      [750, -37.5],
    ])
      expect(sceneAt(doc, ms)[0].at.xCm).toBeCloseTo(x);
  });

  it('la place écrite l’emporte sur la place déduite', () => {
    const position = { xCm: 0, yCm: 100, facingDeg: 90 };
    const [pose] = sceneAt(duel([walk('Fente', { position })]), 1000);
    expect(pose.at.xCm).toBeCloseTo(0);
    expect(pose.at.yCm).toBeCloseTo(100);
    expect(pose.at.facingDeg).toBeCloseTo(90);
    expect(pose.origin).toBe('written');
  });

  it('déplacement sans geste : pose immobile, origine inconnue, libellé gardé', () => {
    const [pose] = sceneAt(duel([walk('Pas de côté maison')]), 500);
    expect(pose).toMatchObject({ origin: 'unknown', unknownLabel: 'Pas de côté maison' });
    expect(pose.at.xCm).toBeCloseTo(-150);
  });

  it('lames : armes écrites, sinon une lame à droite', () => {
    const doc = duel([]);
    doc.fighters[1] = { ...doc.fighters[1], weapons: { right: 'none', left: 'dagger' } };
    const [one, two] = sceneAt(doc, 0);
    expect(one.blades).toMatchObject([{ hand: 'right', kind: 'saber' }]);
    expect(two.blades).toMatchObject([{ hand: 'left', kind: 'dagger' }]);
    expect(two.blades[0].tip.x).toBeLessThan(two.blades[0].base.x);
  });
});

describe('dialogues', () => {
  const doc = (speech: string): Choreography => {
    const base = addFighter(addFighter(emptyChoreography('t')));
    const move = { ...emptyMove(1), ...(speech && { speech }) };
    return {
      ...base,
      sequences: [{ type: 'stage', description: '', actions: [{ moves: [move] }] }],
    };
  };

  it('porte la réplique sur la pose du combattant qui parle', () => {
    const [one, two] = sceneAt(doc('En garde !'), 0);
    expect(one.speech).toBe('En garde !');
    expect(two.speech).toBeUndefined();
  });

  it('allonge une action sans durée écrite, avec une borne', () => {
    expect(sceneDuration(doc(''))).toBe(1000);
    expect(sceneDuration(doc('a'.repeat(50)))).toBe(3000);
    expect(sceneDuration(doc('a'.repeat(500)))).toBe(10_000);
  });

  it('découpe la bulle en lignes bornées', () => {
    expect(bubbleLines('Rendez-moi mon épée, monsieur le comte')).toEqual([
      'Rendez-moi mon épée,',
      'monsieur le comte',
    ]);
    const long = bubbleLines('mot '.repeat(80));
    expect(long).toHaveLength(4);
    expect(long[3].endsWith('…')).toBe(true);
  });
});

describe('dialogues : durée', () => {
  const stage = (
    moves: ChoreographyMove[],
    durationMs?: number,
    pauseMs?: number
  ): Choreography => {
    const base = addFighter(addFighter(emptyChoreography('t')));
    return {
      ...base,
      sequences: [{ type: 'stage', description: '', pauseMs, actions: [{ moves, durationMs }] }],
    };
  };
  const say = (fighter: number, speech: string): ChoreographyMove => ({
    ...emptyMove(fighter),
    speech,
  });

  it('suit la réplique la plus longue ; la durée écrite l’emporte', () => {
    const moves = [say(1, 'a'.repeat(20)), say(2, 'b'.repeat(100))];
    expect(sceneDuration(stage(moves))).toBe(6000);
    expect(sceneDuration(stage(moves, 800))).toBe(800);
  });

  it('se tait après l’action', () => {
    const doc = stage([say(1, 'Halte')], 1000, 2000);
    const next = { ...doc, sequences: [...doc.sequences, ...stage([], 1000).sequences] };
    expect(sceneAt(next, 1000)[0].speech).toBe('Halte');
    expect(sceneAt(next, 1500)[0].speech).toBeUndefined();
  });
});

describe('bord du plateau (docs/adr/0123)', () => {
  const walk = (start?: { xCm: number; yCm: number; facingDeg: number }) => {
    let doc = addFighter(emptyChoreography('t'));
    if (start) doc = { ...doc, fighters: [{ ...doc.fighters[0], start }] };
    doc = addSequence(doc, 'phrase');
    let phrase = doc.sequences[0];
    for (let i = 0; i < 20; i++) {
      phrase = addAction(phrase);
      phrase = setMove(phrase, i, { ...emptyMove(1), footwork: 'Grand recul' });
    }
    doc = { ...doc, sequences: [phrase] };
    return sceneAt(doc, sceneDuration(doc))[0].at;
  };

  it('un déplacement déduit s’arrête au bord', () => {
    expect(walk().xCm).toBe(-400);
  });

  it('un départ écrit dehors est gardé, sans s’éloigner davantage', () => {
    expect(walk({ xCm: -500, yCm: 0, facingDeg: 0 }).xCm).toBe(-500);
  });

  it('une place écrite dehors est gardée telle quelle', () => {
    let doc = addSequence(addFighter(emptyChoreography('t')), 'phrase');
    const position = { xCm: 900, yCm: 0, facingDeg: 0 };
    const phrase = setMove(addAction(doc.sequences[0]), 0, { ...emptyMove(1), position });
    doc = { ...doc, sequences: [phrase] };
    expect(sceneAt(doc, sceneDuration(doc))[0].at).toEqual(position);
  });
});

describe('bord d’un plateau déclaré', () => {
  it('suit sa largeur et sa profondeur', () => {
    let doc = addSequence(addFighter(emptyChoreography('t')), 'phrase');
    doc = {
      ...doc,
      stage: { widthCm: 200, depthCm: 100, audience: 'front' },
      fighters: [{ ...doc.fighters[0], start: { xCm: 0, yCm: 0, facingDeg: 90 } }],
    };
    let phrase = doc.sequences[0];
    for (let i = 0; i < 10; i++) {
      phrase = addAction(phrase);
      phrase = setMove(phrase, i, { ...emptyMove(1), footwork: 'Grand recul' });
    }
    doc = { ...doc, sequences: [phrase] };
    expect(sceneAt(doc, sceneDuration(doc))[0].at.yCm).toBe(-50);
  });
});
