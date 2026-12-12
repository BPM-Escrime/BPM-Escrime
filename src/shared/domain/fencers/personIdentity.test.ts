/**
 * Même personne dans deux épreuves (#2701, docs/adr/0071 §1) : licence, sinon nom + prénom +
 * date de naissance connus des deux côtés.
 */
import { describe, expect, it } from 'vitest';
import { licenseKey, nameKey, samePerson, samePersonPairs, shortName } from './personIdentity';

describe('personIdentity (docs/adr/0071 §1)', () => {
  it('même licence, espaces et casse ignorés : même personne, même si les noms diffèrent', () => {
    expect(licenseKey({ license: ' 12 34ab ' })).toBe('1234AB');
    expect(
      samePerson({ license: '1234ab', lastName: 'Roux' }, { license: '12 34AB', lastName: 'Rous' })
    ).toBe(true);
  });

  it('deux licences différentes : personnes différentes, même nom et même date', () => {
    const p = { lastName: 'Roux', firstName: 'Théo', birthDate: '2010-05-04' };
    expect(samePerson({ ...p, license: '1' }, { ...p, license: '2' })).toBe(false);
  });

  it('une licence absente : nom, prénom et date de naissance (accents, casse, espaces ignorés)', () => {
    const a = { license: '1', lastName: 'Le Roux', firstName: 'Théo', birthDate: '2010-05-04' };
    const b = { lastName: 'LEROUX', firstName: 'theo', birthDate: '2010-05-04' };
    expect(nameKey(b)).toBe('leroux|theo|2010-05-04');
    expect(samePerson(a, b)).toBe(true);
  });

  it('tirets et apostrophes ignorés : « Jean-Luc » = « Jean Luc », « D’Artagnan » = « Dartagnan »', () => {
    const d = '2010-05-04';
    expect(
      samePerson(
        { lastName: "D'Artagnan", firstName: 'Jean-Luc', birthDate: d },
        { lastName: 'Dartagnan', firstName: 'Jean Luc', birthDate: d }
      )
    ).toBe(true);
    expect(nameKey({ lastName: 'D’Artagnan', firstName: 'Jean-Luc', birthDate: d })).toBe(
      'dartagnan|jeanluc|2010-05-04'
    );
  });

  it('sans licence : la date de naissance est exigée des deux côtés (homonymes écartés)', () => {
    expect(
      samePerson({ lastName: 'Roux', firstName: 'Théo' }, { lastName: 'Roux', firstName: 'Théo' })
    ).toBe(false);
    expect(
      samePerson(
        { lastName: 'Roux', firstName: 'Théo', birthDate: '2010-05-04' },
        { lastName: 'Roux', firstName: 'Théo', birthDate: '2011-05-04' }
      )
    ).toBe(false);
  });

  it('paires par licence ou par nom, vérifiées par la même règle', () => {
    const people = [
      { license: 'A', lastName: 'Roux', firstName: 'Théo', birthDate: '2010-05-04' },
      { license: 'B', lastName: 'Roux', firstName: 'Théo', birthDate: '2010-05-04' },
      { lastName: 'Roux', firstName: 'Théo', birthDate: '2010-05-04' },
      { license: 'A' },
    ];
    // 0-1 : licences différentes ; 0-2, 1-2 : nom ; 0-3 : licence
    expect(samePersonPairs(people)).toEqual([
      [0, 2],
      [0, 3],
      [1, 2],
    ]);
  });

  it('nom court : initiale du prénom et nom', () => {
    expect(shortName({ firstName: 'théo', lastName: 'Roux' })).toBe('T. Roux');
    expect(shortName({ lastName: 'Roux' })).toBe('Roux');
  });
});
