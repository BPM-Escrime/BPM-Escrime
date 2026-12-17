import { describe, expect, it } from 'vitest';
import {
  addCards,
  boutCardsString,
  cardCode,
  emptyCardCounts,
  MAX_BOUT_CARDS,
  normalizeCards,
  totalCards,
} from './boutCards';

describe('cartons des combats du club (ADR-0094)', () => {
  it('traduit les types de la tablette', () => {
    expect(cardCode('white')).toBe('B');
    expect(cardCode('yellow')).toBe('J');
    expect(cardCode('red')).toBe('R');
    expect(cardCode('black')).toBe('N');
    expect(cardCode('p-yellow')).toBe('P');
    expect(cardCode('p-red')).toBe('P');
    expect(cardCode('p-black')).toBe('P');
    expect(cardCode('green')).toBeUndefined();
    expect(cardCode(3)).toBeUndefined();
  });

  it('construit la chaîne dans l’ordre, types inconnus écartés', () => {
    expect(boutCardsString(['yellow', 'x', 'p-red', 'red'])).toBe('JPR');
    expect(boutCardsString([])).toBe('');
  });

  it('plafonne la chaîne', () => {
    expect(boutCardsString(Array(80).fill('white'))).toHaveLength(MAX_BOUT_CARDS);
  });

  it('normalise la valeur relue en base', () => {
    expect(normalizeCards(null)).toBeUndefined();
    expect(normalizeCards(undefined)).toBeUndefined();
    expect(normalizeCards('')).toBe('');
    expect(normalizeCards('JxR?')).toBe('JR');
  });

  it('cumule par code', () => {
    const c = emptyCardCounts();
    addCards(c, 'JJRN');
    addCards(c, undefined);
    addCards(c, 'PB');
    expect(c).toEqual({ B: 1, J: 2, R: 1, N: 1, P: 1 });
    expect(totalCards(c)).toBe(6);
  });
});
