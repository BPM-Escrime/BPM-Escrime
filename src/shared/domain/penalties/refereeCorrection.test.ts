import { describe, it, expect } from 'vitest';
import { refereeMayCancel } from './refereeCorrection';

const card = (id: string, holder: string, black = false) => ({ id, holder, black });

describe('refereeMayCancel (docs/adr/0104 § 8)', () => {
  const cards = [card('1', 'a'), card('2', 'b'), card('3', 'a')];
  it('dernier carton de son porteur seulement', () => {
    expect(refereeMayCancel(cards, '3')).toBe(true);
    expect(refereeMayCancel(cards, '2')).toBe(true);
    expect(refereeMayCancel(cards, '1')).toBe(false);
    expect(refereeMayCancel(cards, 'x')).toBe(false);
  });
  it('jamais un noir', () => {
    expect(refereeMayCancel([card('1', 'a', true)], '1')).toBe(false);
  });
});
