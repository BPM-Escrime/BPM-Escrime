/**
 * Couleur d'en-tête lisible (#2471, RGAA 3.2)
 */
import { describe, expect, it } from 'vitest';
import { headerContrast, readableHeaderColor } from './readableHeaderColor';

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

describe('readableHeaderColor', () => {
  it('couleur claire (cyan, jaune) assombrie jusqu’à 4,5:1', () => {
    for (const c of ['#06b6d4', '#facc15', '#22c55e', '#ffffff']) {
      const out = readableHeaderColor(c)!;
      expect(out).not.toBe(c);
      expect(headerContrast(rgb(out))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('couleur déjà lisible : inchangée', () => {
    expect(readableHeaderColor('#1e3a8a')).toBe('#1e3a8a');
  });

  it('absente ou illisible : renvoyée telle quelle', () => {
    expect(readableHeaderColor(undefined)).toBeUndefined();
    expect(readableHeaderColor('var(--x)')).toBe('var(--x)');
  });
});
