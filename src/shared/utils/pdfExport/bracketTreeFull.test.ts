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

// Heure annoncée de chaque tour en en-tête (docs/adr/0079 §9, docs/adr/0064)
describe('arbre : heure annoncée de chaque tour en en-tête', () => {
  const at = (h: number, m: number) => new Date(2026, 11, 15, h, m, 40).toISOString();
  const withTimes = (ms: TableauMatchForPDF[], times: Record<number, string>) =>
    ms.map(m => ({ ...m, announcedStart: times[m.round] ?? null }));
  const generate = (ms: TableauMatchForPDF[]) =>
    generateFullBracketTreeHTML([{ title: 'Tableau de 8', matches: ms }], 'Arbre');

  it('nom du tour suivi de HH:MM locale, à la minute, sans « ≈ »', () => {
    const html = generate(
      withTimes(bracket(8, 'm'), { 8: at(10, 5), 4: at(11, 30), 2: at(12, 0) })
    );
    expect(html).toContain('Quarts de finale · 10:05');
    expect(html).toContain('Demi-finales · 11:30');
    expect(html).toContain('Finale · 12:00');
    expect(html).not.toContain('≈');
  });

  it('sans version publiée : en-têtes sans heure, comme avant', () => {
    const html = generate(bracket(8, 'm'));
    expect(html).toContain('>Quarts de finale</text>');
    expect(html).not.toContain(' · ');
  });

  it('grand tableau découpé en tuiles : même en-tête', () => {
    const html = generateFullBracketTreeHTML(
      [{ title: 'Tableau de 32', matches: withTimes(bracket(32, 'm'), { 32: at(9, 0) }) }],
      'Arbre'
    );
    expect(html).toContain('Tableau de 32 · 09:00');
  });
});

// Rang d'entrée dans le tableau et club, comme l'arbre de BellePoule
describe('arbre : rang d’entrée et club', () => {
  const seeded = (size: number) =>
    bracket(size, 'm').map(m =>
      m.round === size
        ? {
            ...m,
            seedA: m.position + 1,
            seedB: size - m.position,
            fencerA: { ...m.fencerA!, club: 'NANTES NEC' },
            fencerB: { ...m.fencerB!, club: 'R&D <Club>' },
          }
        : m
    );
  const seedSpan = (n: number) => `<tspan font-weight="700" fill="#64748b">${n}</tspan> `;

  it.each([
    ['a4', 16],
    ['a3', 32],
    ['a4', 32],
    ['a4', 64],
  ] as const)('%s, tableau de %i : rang devant le nom, club imprimé et échappé', (paper, size) => {
    const html = generateFullBracketTreeHTML(
      [{ title: `Tableau de ${size}`, matches: seeded(size) }],
      'Arbre',
      undefined,
      undefined,
      paper
    );
    expect(html).toContain(seedSpan(1));
    expect(html).toContain(seedSpan(size));
    expect(html).toContain('NANTES NEC');
    expect(html).toContain('R&amp;D &lt;Club&gt;');
    expect(html).not.toContain('<Club>');
  });

  it('exempté : sur sa branche avec rang et club, sans mention ni case d’en face', () => {
    const ms = seeded(8).map(m =>
      m.round === 8 && m.position === 0 ? { ...m, fencerB: null, seedB: null, isBye: true } : m
    );
    const html = generateFullBracketTreeHTML([{ title: 'Tableau de 8', matches: ms }], 'Arbre');
    expect(html).toContain(`${seedSpan(1)}MA80 m.`);
    expect(html).toContain('>NANTES NEC</text>');
    expect(html).not.toContain('Exempté');
    // Ligne d'en face blanche, sans pointillés de case à remplir
    const firstBox = html.slice(
      html.indexOf('MA80 m.'),
      html.indexOf('</g>', html.indexOf('MA80 m.'))
    );
    expect(firstBox).not.toContain('stroke-dasharray');
  });

  it('tours suivants : pas de rang', () => {
    const html = generateFullBracketTreeHTML(
      [{ title: 'Tableau de 8', matches: bracket(8, 'm') }],
      'Arbre'
    );
    expect(html).not.toContain('fill="#64748b">1</tspan>');
  });
});
