/** Gestes réglés par le club ou le poste (docs/adr/0123, lot 6) */
import { describe, expect, it } from 'vitest';
import { ChoreographySchema, ChoreographyTermSchema } from '../../api/choreographySchema';
import { readChoreography, writeChoreFile } from './choreDocument';
import {
  defaultTuning,
  newTerms,
  previewChoreography,
  refreshGestures,
  withGestures,
  type GestureTuning,
} from './gestures';
import { sceneAt, sceneDuration } from './scene';
import { normalizeTerms, type ChoreographyTerm } from './terms';

const tuning: GestureTuning = {
  base: 'Estoc',
  height: 30,
  side: -1,
  sense: 1,
  amplitude: 0.5,
};
const term: ChoreographyTerm = { kind: 'technique', label: 'Botte maison', gesture: tuning };
/** Document qui emploie le terme, sans copie */
const written = () => {
  const { gestures: _none, ...doc } = previewChoreography('technique', 'Botte maison', tuning);
  return doc;
};
// En préparation : au contact, la mesure conduit la main vers la cible
const tip = (doc: ReturnType<typeof written>) => sceneAt(doc, 250)[0].skeleton.rightHand;

describe('gestes réglés', () => {
  it('sans copie le terme est inconnu ; avec elle il est joué, réglé', () => {
    expect(sceneAt(written(), 500)[0].unknownLabel).toBe('Botte maison');
    const played = withGestures(written(), [term]);
    expect(sceneAt(played, 500)[0].unknownLabel).toBeUndefined();
    const higher = withGestures(written(), [{ ...term, gesture: { ...tuning, height: -30 } }]);
    expect(tip(played).z).toBeGreaterThan(tip(higher).z);
  });

  it('la copie l’emporte sur le vocabulaire, qui n’agit que sur demande', () => {
    const saved = withGestures(written(), [term]);
    const changed = [{ ...term, gesture: { ...tuning, height: -20 } }];
    expect(withGestures(saved, changed).gestures![0].gesture.height).toBe(30);
    expect(refreshGestures(saved, changed).gestures![0].gesture.height).toBe(-20);
    expect(refreshGestures(saved, []).gestures).toEqual(saved.gestures);
  });

  it('déjà enregistré sans copie : le réglage du vocabulaire attend la demande', () => {
    const saved = written();
    expect(newTerms(saved, [term])).toEqual([]);
    expect(withGestures(saved, newTerms(saved, [term])).gestures).toBeUndefined();
    const empty = { ...saved, sequences: [] };
    expect(newTerms(empty, [term])).toEqual([term]);
  });

  it('coup de pied et coup de tête : hauteur, amplitude et côté agissent', () => {
    const at = (base: string, patch: Partial<GestureTuning>) =>
      sceneAt(
        previewChoreography('technique', 'Ruade', { ...defaultTuning(base), ...patch }),
        500
      )[0].skeleton;
    const full = at('Coup de pied', {});
    expect(at('Coup de pied', { amplitude: 0.3 }).rightFoot.z).toBeLessThan(full.rightFoot.z);
    expect(at('Coup de pied', { height: -20 }).rightFoot.z).toBeLessThan(full.rightFoot.z);
    expect(at('Coup de pied', { side: -1 }).rightFoot.y).not.toBeCloseTo(full.rightFoot.y);
    expect(at('Coup de tête', { amplitude: 0.3 }).head.x).toBeLessThan(
      at('Coup de tête', {}).head.x
    );
  });

  it('un geste moins ample garde la mesure : atteint de près, « hors de mesure » de loin', () => {
    const played = (gap: number) => {
      const doc = previewChoreography('technique', 'Botte', {
        ...defaultTuning('Estoc'),
        amplitude: 0.5,
      });
      doc.fighters = doc.fighters.map((f, i) => ({
        ...f,
        start: { ...f.start!, xCm: i === 0 ? -gap : gap },
      }));
      return sceneAt(doc, 500)[0].outOfMeasure;
    };
    expect(played(100)).toBeUndefined();
    expect(played(300)).toBe(true);
  });

  it('sens inverse, côté d’un pas, hors de portée signalé', () => {
    const tipOf = (sense: 1 | -1) =>
      sceneAt(
        previewChoreography('technique', 'Ronde', { ...defaultTuning('Orbite'), sense }),
        250
      )[0].blades[0].tip.y;
    expect(tipOf(-1)).not.toBeCloseTo(tipOf(1));
    const yOf = (side: 1 | -1) =>
      sceneAt(
        previewChoreography('footwork', 'Écart', {
          ...defaultTuning('Déplacement latéral interne'),
          side,
        }),
        1000
      )[0].at.yCm;
    expect(yOf(-1)).toBeCloseTo(-yOf(1));
    const low = previewChoreography('technique', 'Ras', { ...defaultTuning('Estoc'), height: -60 });
    expect(sceneAt(low, 250)[0].limited).toBe(true);
  });

  it('copie limitée aux termes employés', () => {
    const other = { ...term, label: 'Autre' };
    expect(withGestures(written(), [term, other]).gestures).toHaveLength(1);
    expect(withGestures(written(), [other]).gestures).toBeUndefined();
  });

  it('déplacement réglé : amplitude et côté', () => {
    const at = (gesture: GestureTuning) =>
      sceneAt(previewChoreography('footwork', 'Pas maison', gesture), 1000)[0].at;
    const full = at(defaultTuning('Marche'));
    const half = at({ ...defaultTuning('Marche'), amplitude: 0.5 });
    expect(half.xCm - -100).toBeCloseTo((full.xCm - -100) / 2);
  });

  it('gardé par le vocabulaire, le schéma et l’aller-retour .chore', () => {
    expect(normalizeTerms([term])[0].gesture).toEqual(tuning);
    expect(ChoreographyTermSchema.parse(term).gesture).toEqual(tuning);
    expect(
      ChoreographyTermSchema.safeParse({ ...term, gesture: { ...tuning, height: 90 } }).success
    ).toBe(false);
    const doc = withGestures(written(), [term]);
    expect(ChoreographySchema.parse(doc).gestures).toEqual(doc.gestures);
    expect(readChoreography(writeChoreFile(doc)).gestures).toEqual(doc.gestures);
    expect(sceneDuration(doc)).toBeGreaterThan(0);
  });
});
