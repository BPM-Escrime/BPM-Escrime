/** Chorégraphie d'exemple : jouable, sans terme inconnu ni combattants qui s'éloignent */
import { describe, expect, it } from 'vitest';
import { exampleChoreography } from './example';
import { defaultVocabulary } from './vocabulary';
import { sceneAt, sceneDuration, sceneWarnings, timeline } from './scene';

/** Hasard reproductible, réparti dès le premier tirage (mulberry32) */
const seeded = (seed: number) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

describe('chorégraphie d’exemple', () => {
  it('même hasard, même exemple ; hasard différent, autre exemple', () => {
    expect(exampleChoreography('x', seeded(3))).toEqual(exampleChoreography('x', seeded(3)));
    expect(exampleChoreography('x', seeded(3))).not.toEqual(exampleChoreography('x', seeded(4)));
  });

  it('n’emploie que les termes FFE (ADR-0027 § 6)', () => {
    const ffe = defaultVocabulary('artistic');
    for (let seed = 1; seed <= 200; seed++)
      for (const sequence of exampleChoreography('x', seeded(seed)).sequences)
        for (const move of sequence.actions.flatMap(a => a.moves)) {
          if (move.footwork) expect(ffe.footwork).toContain(move.footwork);
          if (move.rightHand.technique) expect(ffe.technique).toContain(move.rightHand.technique);
          if (move.rightHand.zone) expect(ffe.zone).toContain(move.rightHand.zone);
        }
  });

  it('salut, deux phrases et un final, tous les termes joués et les distances tenues', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const doc = exampleChoreography('x', seeded(seed));
      expect(doc.sequences.map(s => s.type)).toEqual(['salute', 'phrase', 'phrase', 'phrase']);
      expect(doc.fighters).toHaveLength(2);
      for (const step of timeline(doc)) {
        const [one, two] = sceneAt(doc, step.startMs + step.durationMs / 2);
        for (const pose of [one, two]) expect(pose.unknownLabel, `${seed}`).toBeUndefined();
        const gap = Math.hypot(one.at.xCm - two.at.xCm, one.at.yCm - two.at.yCm);
        expect(gap, `seed ${seed}`).toBeGreaterThan(40);
        expect(gap, `seed ${seed}`).toBeLessThan(320);
      }
      expect(sceneDuration(doc)).toBeGreaterThan(8000);
    }
  });

  it('frappes à portée et aucune lame à travers un corps non visé', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const doc = exampleChoreography('x', seeded(seed));
      for (const step of timeline(doc)) {
        const poses = sceneAt(doc, step.startMs + step.durationMs / 2);
        expect(
          poses.map(p => !!p.outOfMeasure),
          `${seed}:${step.sequence}.${step.action}`
        ).toEqual([false, false]);
      }
      expect(sceneWarnings(doc).filter(w => w.kind === 'crossing')).toEqual([]);
    }
  });
});
