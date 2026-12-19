import { describe, expect, it } from 'vitest';
import {
  fencerKey,
  matchFencer,
  matchFencers,
  normalizeLicense,
  normalizeName,
  type ImportFencer,
  type ImportMember,
} from './competitionImport';

const member = (id: string, lastName: string, firstName: string, extra = {}): ImportMember => ({
  id,
  lastName,
  firstName,
  ...extra,
});
const fencer = (id: string, lastName: string, firstName: string, extra = {}): ImportFencer => ({
  id,
  lastName,
  firstName,
  ...extra,
});

describe('normalizeName / normalizeLicense', () => {
  it('casse, accents, ponctuation et espaces', () => {
    expect(normalizeName('  Jean-Luc  Éric ')).toBe('jean luc eric');
    expect(normalizeName("O'Brien")).toBe('o brien');
  });
  it('licence : sans espace, en majuscules, vide = absente', () => {
    expect(normalizeLicense(' 12 34-ab ')).toBe('1234AB');
    expect(normalizeLicense('  ')).toBeUndefined();
    expect(normalizeLicense(undefined)).toBeUndefined();
  });
});

describe('matchFencer', () => {
  const members = [
    member('m1', 'Dupont', 'Léa', { license: '123456', birthYear: 2010 }),
    member('m2', 'Martin', 'Paul'),
    member('m3', 'Martin', 'Paul', { birthYear: 2008 }),
    member('m4', 'Durand', 'Zoé', { license: '999' }),
  ];

  it('licence d’abord, même si le nom diffère', () => {
    const r = matchFencer(fencer('f1', 'DUPONT-X', 'Lea', { license: '12 34 56' }), members);
    expect(r).toMatchObject({ status: 'matched', memberId: 'm1', by: 'license' });
  });

  it('nom normalisé (accents, casse, ordre nom / prénom)', () => {
    const r = matchFencer(fencer('f1', 'léa', 'DUPONT'), members);
    expect(r).toMatchObject({ status: 'matched', memberId: 'm1', by: 'name' });
  });

  it('homonymes à années connues : l’année de naissance départage', () => {
    const twins = [
      member('a1', 'Martin', 'Paul', { birthYear: 2008 }),
      member('a2', 'Martin', 'Paul', { birthYear: 2011 }),
    ];
    expect(matchFencer(fencer('f1', 'Martin', 'Paul', { birthYear: 2011 }), twins)).toMatchObject({
      status: 'matched',
      memberId: 'a2',
    });
    expect(matchFencer(fencer('f1', 'Martin', 'Paul'), twins).status).toBe('ambiguous');
  });

  it('homonymes : ambigu sans année, départagé par l’année de naissance', () => {
    expect(matchFencer(fencer('f1', 'Martin', 'Paul'), members)).toMatchObject({
      status: 'ambiguous',
      candidateIds: ['m2', 'm3'],
    });
    expect(matchFencer(fencer('f1', 'Martin', 'Paul', { birthYear: 2008 }), members)).toMatchObject(
      {
        status: 'ambiguous', // m2 sans année reste possible
      }
    );
    expect(
      matchFencer(fencer('f1', 'Martin', 'Paul', { birthYear: 2008 }), [members[2], members[1]])
    ).toMatchObject({ status: 'ambiguous' });
    expect(matchFencer(fencer('f1', 'Martin', 'Paul', { birthYear: 1990 }), [members[2]])).toEqual(
      expect.objectContaining({ status: 'unknown' })
    );
  });

  it('licence différente des deux côtés : pas la même personne', () => {
    const r = matchFencer(fencer('f1', 'Durand', 'Zoé', { license: '111' }), members);
    expect(r.status).toBe('unknown');
  });

  it('inconnu : aucun membre de ce nom', () => {
    expect(matchFencer(fencer('f1', 'Inconnu', 'Jean'), members).status).toBe('unknown');
    expect(matchFencer(fencer('f1', '', ''), members).status).toBe('unknown');
  });

  it('choix gardé repris ; membre disparu : retour à la règle ; null : ignoré', () => {
    const key = fencerKey(fencer('f1', 'Inconnu', 'Jean'));
    expect(matchFencer(fencer('f1', 'Inconnu', 'Jean'), members, { [key]: 'm2' })).toMatchObject({
      status: 'matched',
      memberId: 'm2',
      by: 'saved',
    });
    expect(matchFencer(fencer('f1', 'Inconnu', 'Jean'), members, { [key]: 'zzz' }).status).toBe(
      'unknown'
    );
    expect(matchFencer(fencer('f1', 'Inconnu', 'Jean'), members, { [key]: null })).toMatchObject({
      status: 'unknown',
      ignored: true,
    });
  });
});

describe('matchFencers', () => {
  it('deux tireurs du fichier sur le même membre : les deux deviennent ambigus', () => {
    const members = [member('m1', 'Dupont', 'Léa')];
    const r = matchFencers([fencer('f1', 'Dupont', 'Léa'), fencer('f2', 'Dupont', 'Lea')], members);
    expect(r.map(x => x.status)).toEqual(['ambiguous', 'ambiguous']);
  });
});
