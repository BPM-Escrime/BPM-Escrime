import { describe, it, expect } from 'vitest';
import { generatePoolHTML } from './poolPdf';
import { generateTableauHTML, type TableauMatchForPDF } from './tableauPdf';
import {
  buildDefaultTemplate,
  buildDefaultColumns,
  templateColumns,
  touchMarksCount,
  type PdfTemplate,
} from '../../types/pdfTemplate.types';
import { MatchStatus, type Pool, type Fencer, type Match } from '../../types';

const fencer = (id: string, lastName: string) =>
  ({ id, lastName, firstName: 'X', club: `Club ${lastName}` }) as unknown as Fencer;

function makePool(maxScore = 5): Pool {
  const a = fencer('a', 'Alpha');
  const b = fencer('b', 'Bravo');
  const match = {
    id: 'm1',
    fencerA: a,
    fencerB: b,
    maxScore,
    status: MatchStatus.NOT_STARTED,
  } as unknown as Match;
  return { id: 'p1', number: 1, fencers: [a, b], matches: [match] } as unknown as Pool;
}

const withColumns = (docType: 'pool' | 'tableau', ids: string[]): PdfTemplate => ({
  ...buildDefaultTemplate(docType),
  columns: buildDefaultColumns(docType).map(c => ({
    ...c,
    visible: ids.includes(c.id),
    order: ids.includes(c.id) ? ids.indexOf(c.id) : 100 + c.order,
  })),
});

const TABLEAU: TableauMatchForPDF[] = [
  {
    id: 'd1',
    round: 8,
    position: 1,
    fencerA: { id: 'a', lastName: 'Alpha', club: 'Club Alpha' },
    fencerB: { id: 'b', lastName: 'Bravo', club: 'Club Bravo' },
    scoreA: null,
    scoreB: null,
    winner: null,
    isBye: false,
  },
];

const headers = (html: string, table: string) => {
  const part = html.slice(html.indexOf(`<table class="${table}"`));
  const head = part.slice(part.indexOf('<thead>'), part.indexOf('</thead>'));
  return [...head.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map(m => m[1]);
};

describe('Colonnes du modèle PDF (#2475)', () => {
  it('sans choix de colonnes : poule et tableau inchangés', () => {
    const pool = generatePoolHTML(makePool(), { visibleColumns: ['victories', 'ratio', 'index'] });
    expect(headers(pool, 'score-grid')).toEqual([
      '#',
      'Tireur',
      '1',
      '2',
      'V',
      'V/M',
      'Ind',
      'Signature',
    ]);
    expect(pool).not.toContain('touch-mark"');
    const tab = generateTableauHTML(TABLEAU, 5, 'T', undefined, buildDefaultTemplate('tableau'));
    expect(headers(tab, 'match-table')).toEqual(['', 'Tireur', 'Score', 'Cartons', 'Signature']);
    expect(tab).toContain('<span class="fencer-club">Club Alpha</span>');
  });

  it('poule : colonnes choisies dans l’ordre du modèle, colonnes de l’écran ignorées', () => {
    const t = withColumns('pool', ['signature', 'rank', 'club']);
    const html = generatePoolHTML(makePool(), { visibleColumns: ['victories'] }, t);
    expect(headers(html, 'score-grid')).toEqual([
      '#',
      'Tireur',
      '1',
      '2',
      'Signature',
      'Rg',
      'Club',
    ]);
  });

  it('poule : touches de 1 au score maximum en face de chaque tireur', () => {
    const t = withColumns('pool', ['touches', 'signature']);
    const html = generatePoolHTML(makePool(10), {}, t);
    expect(headers(html, 'score-grid')).toContain('Touches');
    const marks = [...html.matchAll(/<span class="touch-mark">(\d+)<\/span>/g)].map(m => m[1]);
    // deux tireurs × 10 touches
    expect(marks).toHaveLength(20);
    expect(marks.slice(0, 10)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  });

  it('poule : touches absentes si le score maximum est inconnu ou illimité', () => {
    const t = withColumns('pool', ['touches']);
    expect(generatePoolHTML(makePool(999), {}, t)).not.toContain('touch-mark"');
    expect(generatePoolHTML(makePool(0), {}, t)).not.toContain('touch-mark"');
  });

  it('tableau : ordre choisi, club en colonne, touches 1 … 15', () => {
    const t = withColumns('tableau', ['name', 'club', 'touches', 'score']);
    const html = generateTableauHTML(TABLEAU, 5, 'T', undefined, t, false, undefined, {
      maxScore: 15,
    });
    expect(headers(html, 'match-table')).toEqual(['Tireur', 'Club', 'Touches', 'Score']);
    expect(html).not.toContain('<span class="fencer-club">');
    expect(html).toContain('<td class="fencer-club-cell">Club Alpha</td>');
    expect(html.match(/<span class="touch-mark">/g)).toHaveLength(30);
    expect(html).toContain('<span class="touch-mark">15</span>');
  });

  it('tableau : le nom reste imprimé même décoché, à sa place', () => {
    const t = withColumns('tableau', ['score']);
    const html = generateTableauHTML(TABLEAU, 5, 'T', undefined, t);
    expect(headers(html, 'match-table')).toEqual(['Score', 'Tireur']);
  });

  it('modèle antérieur : colonne nouvelle ajoutée masquée ; autre type ignoré', () => {
    const t: PdfTemplate = {
      ...buildDefaultTemplate('pool'),
      columns: [{ id: 'rank', visible: true, order: 0 }],
    };
    expect(templateColumns(t, 'pool')).toEqual(['rank']);
    expect(templateColumns(t, 'tableau')).toBeUndefined();
    expect(templateColumns(buildDefaultTemplate('pool'), 'pool')).toBeUndefined();
  });

  it('touchMarksCount : entier de 1 à 45', () => {
    expect(touchMarksCount(5)).toBe(5);
    expect(touchMarksCount(45)).toBe(45);
    expect(touchMarksCount(999)).toBe(0);
    expect(touchMarksCount(undefined)).toBe(0);
    expect(touchMarksCount(2.5)).toBe(0);
  });
});
