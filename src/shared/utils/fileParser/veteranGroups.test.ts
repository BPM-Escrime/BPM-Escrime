/**
 * Épreuves vétérans regroupées à l'import (#2684) : catégorie la plus jeune du regroupement,
 * dames V1 à V4 → +35 (docs/adr/0050).
 */
import { describe, expect, it } from 'vitest';
import { Category, Gender, type Competition } from '../../types';
import { mapFederalCategory, parseCompetitionHeader } from './competitionHeader';
import { federalHeaderAttributes } from '../multiFormatExport';

const header = (categorie: string, sexe: string) =>
  parseCompetitionHeader(
    `<BaseCompetitionIndividuelle Type="I" Arme="E" Sexe="${sexe}" Categorie="${categorie}" Date="11.12.2026">`
  )!;

describe('catégories vétérans regroupées (#2684)', () => {
  it('codes des Challenges des Titans : V1-V2 → V1, V34 → V3, VET dames → +35', () => {
    const v12 = header('Vétéran 1 + 2', 'M');
    expect(v12.fields.category).toBe(Category.V1);
    expect(v12.notices).toEqual([]);
    const v34 = header('V34', 'M');
    expect(v34.fields.category).toBe(Category.V3);
    expect(v34.notices).toEqual([]);
    const vet = header('VET', 'F');
    expect(vet.fields.category).toBe(Category.V35);
    expect(vet.notices).toEqual([]);
  });

  it('catégorie la plus jeune, sans casse, accents ni espaces', () => {
    for (const code of [
      'Vétéran 1 + 2',
      'VETERAN 1+2',
      'v12',
      'V1-V2',
      'V1+V2',
      'v1 / v2',
      'V2-V1',
    ]) {
      expect(mapFederalCategory(code, Gender.MALE), code).toBe(Category.V1);
    }
    for (const code of ['V34', 'V3+V4', 'v3-v4', 'Vétérans 3 + 4']) {
      expect(mapFederalCategory(code, Gender.MALE), code).toBe(Category.V3);
    }
    expect(mapFederalCategory('V23', Gender.MALE)).toBe(Category.V2);
    expect(mapFederalCategory('V234', Gender.FEMALE)).toBe(Category.V2);
  });

  it('« VET » : +35 pour les dames, V1 sinon', () => {
    expect(mapFederalCategory('VET', Gender.FEMALE)).toBe(Category.V35);
    expect(mapFederalCategory('Vétérans', Gender.FEMALE)).toBe(Category.V35);
    expect(mapFederalCategory('V1-V4', Gender.FEMALE)).toBe(Category.V35);
    expect(mapFederalCategory('VET', Gender.MALE)).toBe(Category.V1);
    expect(mapFederalCategory('VET')).toBe(Category.V1);
    expect(mapFederalCategory('V1-V4', Gender.MALE)).toBe(Category.V1);
    // Dames regroupées sur une partie seulement des tranches : catégorie la plus jeune
    expect(mapFederalCategory('V12', Gender.FEMALE)).toBe(Category.V1);
  });

  it('codes simples inchangés, codes inconnus toujours signalés', () => {
    expect(mapFederalCategory('V1', Gender.FEMALE)).toBe(Category.V1);
    expect(mapFederalCategory('V4')).toBe(Category.V4);
    expect(mapFederalCategory('+35', Gender.FEMALE)).toBe(Category.V35);
    expect(mapFederalCategory('Senior')).toBe(Category.SENIOR);
    for (const code of ['V5', 'V15', 'VETO', 'V', 'V1-', 'Vétéran 1 et 2']) {
      expect(mapFederalCategory(code, Gender.MALE), code).toBeUndefined();
    }
    expect(header('V15', 'M').notices).toEqual([{ code: 'unknownCategory', value: 'V15' }]);
  });

  it('le libellé du fichier reste dans les données fédérales (restitué à l’export XML)', () => {
    const h = header('Vétéran 1 + 2', 'M');
    expect(h.federal.category).toBe('Vétéran 1 + 2');
    const competition = {
      date: new Date('2026-12-11'),
      weapon: 'E',
      gender: 'M',
      category: Category.V1,
      settings: { federal: h.federal },
    } as unknown as Competition;
    expect(federalHeaderAttributes(competition)).toContain('Categorie="Vétéran 1 + 2"');
  });
});
