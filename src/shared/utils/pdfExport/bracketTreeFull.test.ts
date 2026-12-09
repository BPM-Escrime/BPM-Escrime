/**
 * BPM - Escrime - Arbre entier : tableau principal + tableaux de classement, A4 / A3 (#2602)
 * Licensed under GPL-3.0
 */
import { describe, expect, it } from 'vitest';
import { generateFullBracketTreeHTML } from './bracketTreePdf';
import type { TableauMatchForPDF } from './tableauPdf';

const fencer = (id: string) => ({ id, firstName: id, lastName: id.toUpperCase() }) as never;
const bracket = (size: number, prefix: string): TableauMatchForPDF[] => {
  const out: TableauMatchForPDF[] = [];
  for (let round = size; round >= 2; round /= 2) {
    for (let position = 0; position < round / 2; position++) {
      out.push({
        id: `${prefix}-${round}-${position}`,
        round,
        position,
        fencerA: fencer(`${prefix}a${round}${position}`),
        fencerB: fencer(`${prefix}b${round}${position}`),
        scoreA: null,
        scoreB: null,
        winner: null,
        isBye: false,
      } as TableauMatchForPDF);
    }
  }
  return out;
};
const pages = (html: string) => (html.match(/class="page[ "]/g) ?? []).length;

describe('arbre entier (#2602)', () => {
  it('tableau principal puis tableaux de classement, une page chacun', () => {
    const html = generateFullBracketTreeHTML(
      [
        { title: 'Tableau de 16', matches: bracket(16, 'm') },
        { title: 'Places 5 à 8', matches: bracket(4, 'c') },
      ],
      'Arbre'
    );
    expect(html).toContain('Tableau de 16');
    expect(html).toContain('Places 5 à 8');
    expect(html).toContain('size: A4 landscape');
    expect(pages(html)).toBe(2);
  });

  it('A4 : tableau de 32 découpé en tuiles ; A3 : une seule page', () => {
    const parts = [{ title: 'Tableau de 32', matches: bracket(32, 'm') }];
    expect(pages(generateFullBracketTreeHTML(parts, 'Arbre', undefined, undefined, 'a4'))).toBe(2);
    const a3 = generateFullBracketTreeHTML(parts, 'Arbre', undefined, undefined, 'a3');
    expect(a3).toContain('size: A3 landscape');
    expect(pages(a3)).toBe(1);
  });

  it('aucun match : erreur', () => {
    expect(() => generateFullBracketTreeHTML([{ title: 'x', matches: [] }], 'Arbre')).toThrow();
  });
});
