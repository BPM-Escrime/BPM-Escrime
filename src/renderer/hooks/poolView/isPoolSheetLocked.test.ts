/**
 * Verrou de la feuille de poule au poste (ADR-0072) : tous les tireurs signés → verrouillée ;
 * remise à zéro (liste vide) → déverrouillée ; une nouvelle signature complète → de nouveau verrouillée.
 */
import { describe, it, expect } from 'vitest';
import { isPoolSheetLocked } from './usePoolViewState';

const fencers = [{ id: 'f1' }, { id: 'f2' }];

describe('isPoolSheetLocked (ADR-0072)', () => {
  it('pas de signature : déverrouillée', () => {
    expect(isPoolSheetLocked(fencers, [])).toBe(false);
  });
  it('signatures partielles : déverrouillée', () => {
    expect(isPoolSheetLocked(fencers, ['f1'])).toBe(false);
  });
  it('tous signés : verrouillée', () => {
    expect(isPoolSheetLocked(fencers, ['f1', 'f2'])).toBe(true);
  });
  it('après remise à zéro (liste vide) : déverrouillée, puis reverrouillée à la nouvelle signature complète', () => {
    expect(isPoolSheetLocked(fencers, [])).toBe(false);
    expect(isPoolSheetLocked(fencers, ['f2', 'f1'])).toBe(true);
  });
  it('poule vide : jamais verrouillée', () => {
    expect(isPoolSheetLocked([], ['f1'])).toBe(false);
  });
  it('signatures d’un tireur hors poule : ignorées', () => {
    expect(isPoolSheetLocked(fencers, ['x1', 'f1'])).toBe(false);
  });
});
