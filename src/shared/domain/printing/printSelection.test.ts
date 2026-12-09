/**
 * BPM - Escrime - Choix des documents à imprimer (#2603, docs/adr/0064) : saisie « 1-2;4-5 »,
 * choix par défaut selon l'avancement
 * Licensed under GPL-3.0
 */
import { describe, it, expect } from 'vitest';
import {
  defaultPrintSelection,
  defaultSheetGroups,
  formatNumberSelection,
  isRealTableauSheet,
  parseNumberSelection,
  sheetGroupState,
  type SelectableDocument,
} from './printSelection';

describe('parseNumberSelection', () => {
  it('vide : toutes ; numéros, plages, séparateurs « ; », « , » ou espace', () => {
    expect(parseNumberSelection('')).toEqual([]);
    expect(parseNumberSelection('  ')).toEqual([]);
    expect(parseNumberSelection('3')).toEqual([3]);
    expect(parseNumberSelection('1-2;4-5')).toEqual([1, 2, 4, 5]);
    expect(parseNumberSelection('5, 1 3-4')).toEqual([1, 3, 4, 5]);
    expect(parseNumberSelection('2 - 3;2')).toEqual([2, 3]);
  });

  it('invalide : texte, plage inversée, zéro, numéro absent', () => {
    expect(parseNumberSelection('a')).toBeNull();
    expect(parseNumberSelection('4-2')).toBeNull();
    expect(parseNumberSelection('0')).toBeNull();
    expect(parseNumberSelection('1--2')).toBeNull();
    expect(parseNumberSelection('1-3', [1, 2])).toBeNull();
    expect(parseNumberSelection('1-2', [1, 2, 3])).toEqual([1, 2]);
  });
});

describe('formatNumberSelection', () => {
  it('plages compactes, ordre et doublons ignorés', () => {
    expect(formatNumberSelection([])).toBe('');
    expect(formatNumberSelection([5, 1, 2, 4, 7, 2])).toBe('1-2;4-5;7');
    expect(formatNumberSelection([3])).toBe('3');
    expect(parseNumberSelection(formatNumberSelection([1, 2, 3, 6]))).toEqual([1, 2, 3, 6]);
  });
});

describe('defaultPrintSelection : selon l’avancement', () => {
  const doc = (
    number: number,
    state: SelectableDocument['state'],
    finished = false
  ): SelectableDocument => ({ number, state, finished });

  it('rien d’imprimé, tout à jouer : toutes ([])', () => {
    expect(defaultPrintSelection([doc(1, 'new'), doc(2, 'new')])).toEqual([]);
    expect(defaultPrintSelection([doc(1, null), doc(2, null)])).toEqual([]);
  });

  it('une partie imprimée à jour : seulement les nouvelles ou modifiées', () => {
    expect(defaultPrintSelection([doc(1, 'printed'), doc(2, 'modified'), doc(3, 'new')])).toEqual([
      2, 3,
    ]);
  });

  it('poules finies écartées, sauf si toutes le sont', () => {
    expect(defaultPrintSelection([doc(1, 'new', true), doc(2, 'new'), doc(3, 'new')])).toEqual([
      2, 3,
    ]);
    expect(defaultPrintSelection([doc(1, 'new', true), doc(2, 'new', true)])).toEqual([]);
  });

  it('tout imprimé à jour : réimpression des poules à jouer', () => {
    expect(defaultPrintSelection([doc(1, 'printed', true), doc(2, 'printed')])).toEqual([2]);
    expect(defaultPrintSelection([doc(1, 'printed'), doc(2, 'printed')])).toEqual([]);
  });
});

describe('defaultSheetGroups : feuilles de match selon l’avancement', () => {
  const g = (open: number, fresh: number, printed: number) => ({ open, fresh, printed });

  it('tours entièrement tirés écartés, tableaux de classement compris', () => {
    const r = defaultSheetGroups([
      ['T32', g(0, 16, 0)],
      ['T16', g(8, 8, 0)],
      ['P9-16', g(0, 4, 0)],
    ]);
    expect(r.keys).toEqual(['T16']);
    expect(r.onlyUnprinted).toBe(false);
  });

  it('tour déjà imprimé à jour écarté ; « seulement les nouvelles » coché', () => {
    const r = defaultSheetGroups([
      ['T16', g(8, 0, 8)],
      ['T8', g(4, 2, 2)],
    ]);
    expect(r.keys).toEqual(['T8']);
    expect(r.onlyUnprinted).toBe(true);
  });

  it('tout imprimé : les tours à tirer restent proposés, filtre décoché', () => {
    const r = defaultSheetGroups([
      ['T16', g(0, 0, 8)],
      ['T8', g(4, 0, 4)],
    ]);
    expect(r.keys).toEqual(['T8']);
    expect(r.onlyUnprinted).toBe(false);
  });

  it('tout tiré : tous les tours (réimpression d’archive)', () => {
    expect(
      defaultSheetGroups([
        ['T8', g(0, 4, 0)],
        ['T4', g(0, 2, 0)],
      ]).keys
    ).toEqual(['T8', 'T4']);
  });
});

describe('feuilles de match du tableau', () => {
  it('feuille réelle : ni exempt, ni tireur manquant', () => {
    expect(isRealTableauSheet({ fencerA: 'a', fencerB: 'b' })).toBe(true);
    expect(isRealTableauSheet({ fencerA: 'a', fencerB: 'b', isBye: true })).toBe(false);
    expect(isRealTableauSheet({ fencerA: 'a', fencerB: null })).toBe(false);
  });

  it('état d’un groupe : à tirer sans vainqueur, nouvelles et imprimées', () => {
    const sheets = [
      { id: 1, winner: null },
      { id: 2, winner: 'a' },
      { id: 3, winner: undefined },
    ];
    expect(sheetGroupState(sheets, m => m.id === 2)).toEqual({ open: 2, fresh: 2, printed: 1 });
  });
});
