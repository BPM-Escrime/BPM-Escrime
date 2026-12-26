import { describe, expect, it } from 'vitest';
import { ChoreographySchema } from '../../../api/choreographySchema';
import { readChoreography, writeChoreFile } from '../choreDocument';
import { defaultTuning, previewChoreography, type GestureKey } from '../gestures';
import { composeTechnique, keysOf } from './custom';
import { sceneWarnings } from './checks';
import { keyInstant, sceneAt, timeline } from './scene';
import { techniqueGesture } from './techniques';

const mark = { height: 'chest', side: 'center', reach: 'front' } as const;
const played = (base: string, keys: GestureKey[]) =>
  previewChoreography('technique', 'Botte', { ...defaultTuning(base), keys });

describe('temps placés à la main', () => {
  it('une pointe « zone visée » fait une frappe qui touche au moment dit', () => {
    const doc = played('Parade', [{ at: 30, hand: mark, tip: 'target' }]);
    const pose = sceneAt(doc, 300)[0];
    expect(pose.attacks).toBeDefined();
    expect(pose.outOfMeasure).toBeUndefined();
    expect(sceneAt(doc, 0)[0].at.xCm).toBeCloseTo(-100);
  });

  it('sans zone visée, un geste de frappe ne touche plus', () => {
    const doc = played('Estoc', [{ at: 50, hand: mark, tip: mark }]);
    expect(sceneAt(doc, 500)[0].attacks).toBeUndefined();
  });

  it('buste : baissé, tourné, penché', () => {
    const still = sceneAt(played('Parade', [{ at: 50, hand: mark, tip: mark }]), 500)[0].skeleton;
    const moved = sceneAt(
      played('Parade', [
        { at: 50, hand: mark, tip: mark, crouch: 'deep', twist: 'left', lean: 'forward' },
      ]),
      500
    )[0].skeleton;
    expect(moved.pelvis.z).toBeCloseTo(still.pelvis.z - 30);
    expect(moved.rightShoulder.x).not.toBeCloseTo(still.rightShoulder.x);
    expect(moved.head.x).toBeGreaterThan(still.head.x);
  });

  it('la parade suit le moment de la frappe', () => {
    const doc = played('Estoc', [{ at: 75, hand: mark, tip: 'target' }]);
    doc.gestures!.push({ kind: 'technique', label: 'Garde', gesture: defaultTuning('Parade') });
    doc.sequences[0].actions[0].moves.push({
      ...doc.sequences[0].actions[0].moves[0],
      fighterId: 2,
      rightHand: { technique: 'Parade', zone: '', target: 1 },
    });
    expect(sceneAt(doc, 750)[1].contact).toBeDefined();
    expect(sceneAt(doc, 500)[1].contact).toBeUndefined();
  });

  it('frappe penchée : le buste saisi reste, la mesure aussi', () => {
    const hit = (lean: 'none' | 'forward') => {
      const doc = played('Estoc', [{ at: 50, hand: mark, tip: 'target', lean }]);
      doc.fighters = doc.fighters.map((f, i) => ({
        ...f,
        start: { ...f.start!, xCm: i === 0 ? -155 : 155 },
      }));
      return sceneAt(doc, 500)[0];
    };
    expect(hit('forward').skeleton.head.x).toBeGreaterThan(hit('none').skeleton.head.x);
  });

  it('flexion bornée et signalée, deux « zone visée » refusées', () => {
    const doc = played('Parade', [{ at: 50, hand: mark, tip: mark, crouch: 'deep' }]);
    doc.sequences[0].actions[0].moves[0].footwork = 'Roulade';
    const pose = sceneAt(doc, 500)[0];
    expect(pose.skeleton.pelvis.z).toBeGreaterThanOrEqual(20);
    expect(pose.limited).toBe(true);
    const twice = played('Estoc', [
      { at: 40, hand: mark, tip: 'target' },
      { at: 60, hand: mark, tip: 'target' },
    ]);
    expect(ChoreographySchema.safeParse(twice).success).toBe(false);
  });

  it('parer et frapper des deux mains : chacun son moment', () => {
    const doc = played('Estoc', [{ at: 75, hand: mark, tip: 'target' }]);
    const move = doc.sequences[0].actions[0].moves[0];
    move.rightHand = { technique: 'Estoc', zone: '', target: 0 };
    doc.sequences[0].actions[0].moves.push({
      ...move,
      fighterId: 2,
      rightHand: { technique: 'Botte', zone: '', target: 1 },
      leftHand: { technique: 'Parade', zone: '', target: 1 },
    });
    doc.fighters[1].weapons = { right: 'sword', left: 'dagger' };
    expect(sceneAt(doc, 500)[1].contact).toBeDefined();
    expect(sceneAt(doc, 750)[1].contactAt).toBe(0.75);
  });

  it('la vignette montre le moment de la touche, sinon la mi-action', () => {
    const doc = played('Estoc', [{ at: 75, hand: mark, tip: 'target' }]);
    const [step] = timeline(doc);
    expect(keyInstant(doc, step)).toBe(750);
    expect(keyInstant(played('Parade', [{ at: 30, hand: mark, tip: mark }]), step)).toBe(500);
  });

  it('la touche masquée est jugée au moment du contact', () => {
    const at = (moment: number) => {
      const doc = played('Estoc', [{ at: moment, hand: mark, tip: 'target' }]);
      doc.stage = { widthCm: 1000, depthCm: 800, audience: 'left' };
      return sceneWarnings(doc).some(w => w.kind === 'hidden');
    };
    expect(at(50)).toBe(true);
    expect(at(75)).toBe(true);
  });

  it('le réglage s’applique aux temps placés', () => {
    const keys: GestureKey[] = [{ at: 50, hand: mark, tip: mark }];
    const hand = (height: number) => {
      const doc = played('Parade', keys);
      doc.gestures![0].gesture.height = height;
      return sceneAt(doc, 500)[0].skeleton.rightHand.z;
    };
    expect(hand(20)).toBeCloseTo(hand(0) + 20);
  });

  it('un temps voisin de la touche reste à son repère', () => {
    const rest = { ...mark, reach: 'body' } as const;
    const hand = (keys: GestureKey[]) => sceneAt(played('Estoc', keys), 600)[0].skeleton.rightHand;
    const alone = hand([{ at: 60, hand: rest, tip: mark }]);
    const after = hand([
      { at: 50, hand: mark, tip: 'target' },
      { at: 60, hand: rest, tip: mark },
    ]);
    expect(after.z).toBeCloseTo(alone.z);
    expect(after.x).toBeCloseTo(alone.x, 0);
  });

  it('flexion d’une seule main : l’autre suit le corps', () => {
    const doc = played('Parade', [{ at: 50, hand: mark, tip: mark, crouch: 'deep' }]);
    doc.fighters[0].weapons = { right: 'sword', left: 'dagger' };
    doc.sequences[0].actions[0].moves[0].leftHand = { technique: 'Parade', zone: '', target: 0 };
    const low = sceneAt(doc, 500)[0].skeleton;
    doc.gestures![0].gesture.keys![0].crouch = 'none';
    const high = sceneAt(doc, 500)[0].skeleton;
    expect(high.leftHand.z - low.leftHand.z).toBeCloseTo(30);
  });

  it('reprend les temps du geste de départ', () => {
    const keys = keysOf(techniqueGesture('Estoc')!);
    expect(keys.map(k => k.at)).toEqual([25, 50]);
    expect(keys[1].tip).toBe('target');
    expect(composeTechnique(techniqueGesture('Estoc')!, keys).kind).toBe('strike');
  });

  it('validés par le schéma et gardés par le .chore', () => {
    const keys: GestureKey[] = [
      { at: 20, hand: mark, tip: mark, lean: 'back', crouch: 'slight', twist: 'right' },
      { at: 60, hand: { ...mark, height: 'head' }, tip: 'target' },
    ];
    const doc = played('Estoc', keys);
    expect(ChoreographySchema.safeParse(doc).success).toBe(true);
    expect(readChoreography(writeChoreFile(doc)).gestures?.[0].gesture.keys).toEqual(keys);
    const unordered = played('Estoc', [keys[1], keys[0]]);
    expect(ChoreographySchema.safeParse(unordered).success).toBe(false);
  });
});
