/**
 * BPM - Escrime - Noms des PDF exportés (#2601)
 * Licensed under GPL-3.0
 */
import { describe, expect, it } from 'vitest';
import { fileNamePart } from '../fileNames';
import { pdfFileName, roundsPart } from './fileNames';

describe('noms des PDF', () => {
  it('poule, tour et épreuve, accents conservés', () => {
    expect(pdfFileName(['Poules', 'Tour 1', 'Épée Dames M20'])).toBe(
      'Poules_Tour-1_Épée-Dames-M20.pdf'
    );
  });

  it('caractères interdits et morceaux vides retirés', () => {
    expect(fileNamePart(' Coupe / Ligue : "A" ')).toBe('Coupe-Ligue-A');
    expect(pdfFileName(['Arbre', null, '', 'Tableau de 32'])).toBe('Arbre_Tableau-de-32.pdf');
    expect(pdfFileName([])).toBe('BPM-Escrime.pdf');
  });

  it('nom borné à 120 caractères', () => {
    expect(pdfFileName(['x'.repeat(300)]).length).toBe(124);
  });

  it('tours du tableau en abrégé', () => {
    expect(roundsPart([16])).toBe('T16');
    expect(roundsPart([8, 16])).toBe('T16-T8');
    expect(roundsPart([32, 16, 8])).toBe('T32-T8');
    expect(roundsPart([64, 16])).toBe('T64-T16');
    expect(roundsPart([])).toBe('');
  });
});
