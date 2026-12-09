/**
 * Noms des fichiers enregistrés (#2635) : valides sous Windows, macOS et Linux, liés à l'épreuve.
 */
import { describe, it, expect } from 'vitest';
import {
  exportFileName,
  fileDate,
  fileNamePart,
  fileTimestamp,
  MAX_BASE_CHARS,
  MAX_NAME_BYTES,
} from './fileNames';

const bytes = (s: string) => new TextEncoder().encode(s).length;
/** Ce que Windows refuse dans un nom (Linux et macOS refusent moins) */
// eslint-disable-next-line no-control-regex
const INVALID = /[<>:"/\\|?*\u0000-\u001f\u007f]/;

describe('fileNamePart', () => {
  it.each([
    ['Épée Dames M20', 'Épée-Dames-M20'],
    ['Coupe : finale 1/2', 'Coupe-finale-1-2'],
    ['a<b>c"d|e?f*g\\h', 'a-b-c-d-e-f-g-h'],
    ['  ..Titre..  ', 'Titre'],
    ['-_Titre_-', 'Titre'],
    ['Tab\there\nligne\u007f', 'Tab-here-ligne'],
    ['a\u200bb\u202ec\ufeffd', 'abcd'],
    ['a   --  b', 'a-b'],
    ['a__b', 'a_b'],
    ['Escrime 🤺 club', 'Escrime-🤺-club'],
    ['', ''],
    ['///', ''],
  ])('%j → %j', (input, expected) => {
    expect(fileNamePart(input)).toBe(expected);
  });

  it('null, undefined, nombre', () => {
    expect(fileNamePart(null)).toBe('');
    expect(fileNamePart(undefined)).toBe('');
    expect(fileNamePart(3)).toBe('3');
  });

  it('NFD (macOS) → NFC', () => {
    const nfd = 'Épée';
    expect(fileNamePart(nfd)).toBe('Épée');
    expect(fileNamePart(nfd)).toBe('Épée'.normalize('NFC'));
  });

  it('ascii : accents et ligatures translittérés, le reste retiré', () => {
    expect(fileNamePart('Épée Dames M20', { ascii: true })).toBe('Epee-Dames-M20');
    expect(fileNamePart('Œuvre Straße Łódź', { ascii: true })).toBe('OEuvre-Strasse-Lodz');
    expect(fileNamePart('Escrime 🤺 中文 club', { ascii: true })).toBe('Escrime-club');
  });
});

describe('exportFileName', () => {
  it('morceaux joints par « _ », vides ignorés', () => {
    expect(exportFileName(['Résultats', 'Épée Dames M20'], 'fff')).toBe(
      'Résultats_Épée-Dames-M20.fff'
    );
    expect(exportFileName(['Poules', null, '', undefined, 'Tour 1', 'X'], 'pdf')).toBe(
      'Poules_Tour-1_X.pdf'
    );
    expect(exportFileName(['Journal', 'Match 3'], '.json')).toBe('Journal_Match-3.json');
  });

  it('titre sans caractère valide → morceaux restants, sinon repli', () => {
    expect(exportFileName(['Tireurs', '???'], 'csv')).toBe('Tireurs.csv');
    expect(exportFileName(['///'], 'bpm')).toBe('BPM-Escrime.bpm');
    expect(exportFileName([':'], 'bpm', { fallback: 'Épreuve' })).toBe('Épreuve.bpm');
    expect(exportFileName([], '')).toBe('BPM-Escrime');
  });

  it.each(['CON', 'con', 'Nul', 'COM1', 'lpt9', 'AUX'])(
    'nom réservé de Windows %s → suffixe _',
    r => {
      expect(exportFileName([r], 'csv')).toBe(`${r}_.csv`);
      expect(exportFileName([`${r}.tar`], 'gz')).toBe(`${r}_.tar.gz`);
    }
  );

  it('nom qui contient un nom réservé : inchangé', () => {
    expect(exportFileName(['Console'], 'csv')).toBe('Console.csv');
    expect(exportFileName(['Tireurs', 'CON'], 'csv')).toBe('Tireurs_CON.csv');
  });

  it(`base de ${MAX_BASE_CHARS} caractères au plus, sans séparateur final`, () => {
    const name = exportFileName(['a'.repeat(119), 'bbbb'], 'pdf');
    expect(name).toBe(`${'a'.repeat(119)}.pdf`);
    expect(exportFileName(['x'.repeat(500)], 'pdf')).toBe(`${'x'.repeat(MAX_BASE_CHARS)}.pdf`);
  });

  it(`${MAX_NAME_BYTES} octets UTF-8 au plus, coupe sur un caractère entier`, () => {
    const name = exportFileName(['😀'.repeat(200)], 'pdf');
    expect(bytes(name)).toBeLessThanOrEqual(MAX_NAME_BYTES);
    expect(name).not.toContain('�');
    expect(Array.from(name.replace(/\.pdf$/, '')).every(c => c === '😀')).toBe(true);
    const accented = exportFileName(['é'.repeat(300)], 'xlsx');
    expect(bytes(accented)).toBeLessThanOrEqual(MAX_NAME_BYTES);
  });

  it('ascii : nom envoyé sur un serveur', () => {
    expect(exportFileName(['resultats', 'Épée Dames M20 / Coupe'], 'xml', { ascii: true })).toBe(
      'resultats_Epee-Dames-M20-Coupe.xml'
    );
  });

  it('aucun titre ne produit de nom invalide', () => {
    const titles = [
      'Épée Dames M20 1/2',
      'Coupe : "finale" <A|B>?*',
      '. .',
      'CON',
      '\u0000\u0001\u001f',
      'Épée',
      'é'.repeat(400),
      '  trailing dot. ',
    ];
    for (const t of titles) {
      const name = exportFileName(['Doc', t], 'csv');
      expect(name).not.toMatch(INVALID);
      expect(name).not.toMatch(/^[\s.]|[\s.]\.csv$/);
      expect(bytes(name)).toBeLessThanOrEqual(MAX_NAME_BYTES);
      expect(name).toBe(name.normalize('NFC'));
    }
  });
});

describe('fileTimestamp / fileDate', () => {
  it('heure locale, sans « : »', () => {
    const d = new Date(2026, 11, 9, 14, 5, 59);
    expect(fileTimestamp(d)).toBe('2026-12-09-14-05');
    expect(fileDate(d)).toBe('2026-12-09');
  });
});
