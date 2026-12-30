/** Apparence d'une chorégraphie (docs/adr/0123 § « Apparence ») */
import { describe, expect, it } from 'vitest';
import { ChoreographySchema } from '../../api/choreographySchema';
import { readChoreography, writeChoreFile } from './choreDocument';
import { suitColor } from './colors';
import { addFighter, emptyChoreography } from './edit';

const base = addFighter(emptyChoreography('t'));
const look = {
  suit: '#112233',
  mask: '#445566',
  bladeRight: '#ff0000',
  bladeLeft: '#00ff00',
  glow: true,
};
const styled = {
  ...base,
  fighters: [{ ...base.fighters[0], look }, ...base.fighters.slice(1)],
  stage: {
    widthCm: 800,
    depthCm: 600,
    audience: 'front' as const,
    backdrop: '#000000',
    floor: '#c0ffee',
  },
};

describe('apparence', () => {
  it('fait l’aller-retour par le .chore et passe le schéma', () => {
    const read = readChoreography(writeChoreFile(styled));
    expect(read.fighters[0].look).toEqual(look);
    expect(read.stage).toEqual(styled.stage);
    expect(ChoreographySchema.parse(styled).stage).toEqual(styled.stage);
  });

  it('le schéma du contrat garde `look` à l’enregistrement et refuse une couleur invalide', () => {
    expect(ChoreographySchema.parse(styled).fighters[0].look).toEqual(look);
    for (const key of ['suit', 'mask', 'bladeRight', 'bladeLeft']) {
      const fighters = [{ ...styled.fighters[0], look: { ...look, [key]: 'red' } }];
      expect(ChoreographySchema.safeParse({ ...styled, fighters }).success).toBe(false);
    }
  });

  it('écrit des balises « Bpm », que l’éditeur ASL-FFE ignore, à leur place', () => {
    const xml = writeChoreFile(styled);
    expect(xml).toMatch(/<Combattant>(?:(?!<\/Combattant>)[\s\S])*<BpmApparence>/);
    expect(xml).toMatch(/<BpmScene>(?:(?!<\/BpmScene>)[\s\S])*<BpmAmbiance>/);
    // Sans ces balises (aller-retour par un autre éditeur) : le rendu par défaut
    const stripped = xml.replace(/<(BpmApparence|BpmAmbiance)>[\s\S]*?<\/\1>/g, '');
    const read = readChoreography(stripped);
    expect(read.fighters[0].look).toBeUndefined();
    expect(read.stage?.floor).toBeUndefined();
  });

  it('refuse une couleur qui n’est pas « #rrggbb »', () => {
    const bad = writeChoreFile(styled).replace('#112233', 'url(x)').replace('#c0ffee', 'red');
    const read = readChoreography(bad);
    expect(read.fighters[0].look?.suit).toBeUndefined();
    expect(read.stage?.floor).toBeUndefined();
    const stage = { ...styled.stage, floor: 'red' };
    expect(ChoreographySchema.safeParse({ ...styled, stage }).success).toBe(false);
  });

  it('la tenue choisie remplace la palette', () => {
    expect(suitColor(styled.fighters, styled.fighters[0].id)).toBe('#112233');
    expect(suitColor(base.fighters, base.fighters[0].id)).toBe('#2E86C1');
  });
});
