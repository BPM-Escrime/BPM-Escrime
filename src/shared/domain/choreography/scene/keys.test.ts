import { describe, expect, it } from 'vitest';
import { ChoreographySchema } from '../../../api/choreographySchema';
import { readChoreography, writeChoreFile } from '../choreDocument';
import { defaultTuning, previewChoreography, type GestureKey } from '../gestures';
import { composeTechnique, keysOf } from './custom';
import { sceneAt } from './scene';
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
