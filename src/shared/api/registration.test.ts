import { describe, expect, it } from 'vitest';
import { Category } from '../types';
import { detailsInput, registerInput } from './registration';

describe('tireur saisi ou importé → commandes d’inscription : catégorie (docs/adr/0039)', () => {
  it('catégorie reconnue transmise, vide ou inconnue effacée', () => {
    expect(detailsInput({ category: Category.V1 })).toEqual({ category: 'V1' });
    expect(detailsInput({ category: undefined })).toEqual({ category: null });
    expect(detailsInput({ club: 'X' })).toEqual({ club: 'X' });
  });

  it('inscription : catégorie importée gardée', () => {
    expect(registerInput({ lastName: 'A', firstName: 'B', category: Category.U17 })).toMatchObject({
      category: 'U17',
    });
  });
});

describe('date de naissance → jour du contrat', () => {
  it('minuit local (fichiers FFF, saisie) : même jour, quel que soit le fuseau', () => {
    expect(detailsInput({ birthDate: new Date(2001, 3, 5) })).toEqual({ birthDate: '2001-04-05' });
  });

  it('minuit UTC (base) : même jour', () => {
    expect(detailsInput({ birthDate: new Date('2001-04-05T00:00:00.000Z') })).toEqual({
      birthDate: '2001-04-05',
    });
  });

  it('absente : effacée', () => {
    expect(detailsInput({ birthDate: undefined })).toEqual({ birthDate: null });
  });
});
