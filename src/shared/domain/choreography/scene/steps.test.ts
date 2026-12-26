import { describe, expect, it } from 'vitest';
import { ChoreographySchema } from '../../../api/choreographySchema';
import { readChoreography, writeChoreFile } from '../choreDocument';
import { defaultTuning, previewChoreography, type FootworkStep } from '../gestures';
import { composeFootwork, stepsOf } from './custom';
import { footworkAt, footworkGesture } from './footwork';
import { sceneAt } from './scene';

const still = { advance: 'none', side: 'none', turn: 'none', level: 'none' } as const;
const step = (at: number, given: Partial<FootworkStep> = {}): FootworkStep => ({
  ...still,
  stance: 'guard',
  at,
  ...given,
});
const played = (steps: FootworkStep[], base = 'Marche') =>
  previewChoreography('footwork', 'Pas maison', { ...defaultTuning(base), steps });

describe('déplacement placé à la main', () => {
  it('bassin, orientation et niveau suivent les temps', () => {
    const doc = played([step(50, { advance: 'forward', side: 'left', level: 'deep' }), step(100)]);
    const mid = sceneAt(doc, 500)[0];
    expect(mid.at.xCm).toBeCloseTo(-50);
    expect(mid.at.yCm).toBeCloseTo(50);
    expect(mid.skeleton.pelvis.z).toBeCloseTo(50);
    expect(sceneAt(doc, 1000)[0].at.xCm).toBeCloseTo(-100);
  });

  it('sans temps à 100, la dernière place est tenue', () => {
    const end = sceneAt(played([step(40, { advance: 'farForward', turn: 'left' })]), 1000)[0];
    expect(end.at.xCm).toBeCloseTo(0);
    expect(end.at.facingDeg).toBe(90);
  });

  it('reprend les temps du déplacement de départ', () => {
    const steps = stepsOf(footworkGesture('Fente')!);
    expect(steps.map(s => s.at)).toEqual([50, 100]);
    expect(steps[0]).toMatchObject({ advance: 'forward', stance: 'wide' });
  });

  it('voltes reprises : même sens et mêmes angles que le geste de départ', () => {
    for (const label of ['Demi-Volte avant externe', 'Contre Volte avant', 'Volte', 'Butterfly']) {
      const base = footworkGesture(label)!;
      const again = composeFootwork(base, stepsOf(base));
      for (const t of [0.25, 0.5, 0.75, 1])
        expect([label, t, footworkAt(again, t).turn]).toEqual([label, t, footworkAt(base, t).turn]);
    }
  });

  it('demi-tour seul à gauche, pieds tenus en garde après le dernier temps', () => {
    const doc = played([step(40, { turn: 'half', stance: 'wide' })]);
    expect(sceneAt(doc, 200)[0].at.facingDeg).toBe(90);
    const { keys } = composeFootwork(footworkGesture('Marche')!, doc.gestures![0].gesture.steps!);
    expect(keys[keys.length - 1]).toMatchObject({ at: 1, turn: 180, stride: 60, lift: 0 });
  });

  it('le réglage s’applique aux temps placés', () => {
    const doc = played([step(100, { advance: 'forward' })]);
    doc.gestures![0].gesture.amplitude = 0.5;
    expect(sceneAt(doc, 1000)[0].at.xCm).toBeCloseTo(-75);
  });

  it('validés par le schéma et gardés par le .chore', () => {
    const steps = [step(30, { turn: 'fullRight', level: 'jump', stance: 'narrow' }), step(100)];
    const doc = played(steps);
    expect(ChoreographySchema.safeParse(doc).success).toBe(true);
    expect(readChoreography(writeChoreFile(doc)).gestures?.[0].gesture.steps).toEqual(steps);
    expect(ChoreographySchema.safeParse(played([steps[1], steps[0]])).success).toBe(false);
  });
});
