/** Figurants placés et décor (docs/adr/0123) */
import { describe, expect, it } from 'vitest';
import { ChoreographySchema } from '../../../api/choreographySchema';
import { readChoreography, writeChoreFile } from '../choreDocument';
import { addFighter, emptyChoreography } from '../edit';
import type { Choreography } from '../choreography.types';
import { orbitCamera, projectScene } from './camera';
import { sceneWarnings } from './checks';
import { DEFAULT_STAGE, sceneAt } from './scene';
import { stageSetting } from './setting';

const extra = { lastName: 'Roux', firstName: 'Ana', license: '', role: 'Figurant' };
const position = { xCm: 100, yCm: -50, facingDeg: 270 };
const piece = { label: '<Trône>', xCm: 0, yCm: 200, widthCm: 120, depthCm: 80 };
const doc: Choreography = {
  ...addFighter(emptyChoreography('t')),
  assistants: [{ ...extra, position }, extra],
  decor: [piece],
};

describe('figurants et décor', () => {
  it('seuls les assistants placés sont sur le plateau', () => {
    expect(stageSetting(doc)).toEqual({
      extras: [{ name: 'Ana Roux', at: position }],
      decor: [piece],
    });
  });

  it('aller-retour .chore et schéma', () => {
    const text = writeChoreFile(doc);
    expect(text).toContain('<BpmDecors>');
    const back = readChoreography(text);
    expect(back.decor).toEqual([piece]);
    expect(back.assistants).toEqual(doc.assistants);
    expect(ChoreographySchema.parse(doc).decor).toEqual([piece]);
  });

  it('bornes : 30 éléments, 100 caractères', () => {
    const many = { ...doc, decor: Array.from({ length: 31 }, () => piece) };
    expect(ChoreographySchema.safeParse(many).success).toBe(false);
    const long = { ...doc, decor: [{ ...piece, label: 'x'.repeat(101) }] };
    expect(ChoreographySchema.safeParse(long).success).toBe(false);
    expect(readChoreography(writeChoreFile(many)).decor).toHaveLength(30);
  });

  it('dessinés en 3D, sans effet sur les avertissements ni les combattants', () => {
    const camera = orbitCamera(0, 12, 750);
    const poses = sceneAt(doc, 0);
    const bare = projectScene(poses, DEFAULT_STAGE, camera);
    const full = projectScene(poses, DEFAULT_STAGE, camera, undefined, stageSetting(doc));
    expect(full.length).toBe(bare.length + 6);
    const { decor: _, ...rest } = doc;
    expect(sceneWarnings(doc)).toEqual(sceneWarnings({ ...rest, assistants: [] }));
  });
});
