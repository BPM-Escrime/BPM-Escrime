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
  it('sans choix de colonnes : poule inchangée, tableau avec rang d’entrée et club', () => {
    const played = makePool();
    played.matches[0] = {
      ...played.matches[0],
      status: MatchStatus.FINISHED,
      scoreA: { value: 5, isVictory: true },
      scoreB: { value: 1, isVictory: false },
    } as Match;
    const pool = generatePoolHTML(played, { visibleColumns: ['victories', 'ratio', 'index'] });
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
    expect(pool).not.toContain('<td class="touches-cell"');
    const tab = generateTableauHTML(TABLEAU, 5, 'T', undefined, buildDefaultTemplate('tableau'));
    expect(headers(tab, 'match-table')).toEqual([
      '',
      'Rg',
      'Tireur',
      'Club',
      'Score',
      'Cartons',
      'Signature',
    ]);
    expect(tab).toContain('<td class="fencer-club-cell">Club Alpha</td>');
    expect(tab).not.toContain('<span class="fencer-club">');
  });

  it('tableau : rang d’entrée de chaque tireur dans sa colonne, vide sans rang', () => {
    const seeded = [{ ...TABLEAU[0], seedA: 3, seedB: 14 }];
    const tab = generateTableauHTML(seeded, 5, 'T', undefined, buildDefaultTemplate('tableau'));
    expect(tab).toContain('<td class="seed-cell">3</td>');
    expect(tab).toContain('<td class="seed-cell">14</td>');
    const bare = generateTableauHTML(TABLEAU, 5, 'T', undefined, buildDefaultTemplate('tableau'));
    expect(bare).toContain('<td class="seed-cell"></td>');
  });

  it('poule : colonnes choisies dans l’ordre du modèle, colonnes de l’écran ignorées', () => {
    const t = withColumns('pool', ['name', 'matrix', 'signature', 'rank', 'club']);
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

  it('poule : pas de colonne touches, même dans un ancien modèle qui la cochait (#2536)', () => {
    const legacy: PdfTemplate = {
      ...buildDefaultTemplate('pool'),
      columns: [
        { id: 'touches', visible: true, order: 0 },
        { id: 'signature', visible: true, order: 10 },
      ],
    };
    const html = generatePoolHTML(makePool(10), {}, legacy);
    expect(headers(html, 'score-grid')).toEqual(['#', 'Tireur', '1', '2', 'Signature']);
    expect(html).not.toContain('<td class="touches-cell"');
    expect(templateColumns(legacy, 'pool')).toEqual(['name', 'matrix', 'signature']);
  });

  it('poule : tireur et matrice réordonnables, imprimés même décochés (#2726)', () => {
    const t = withColumns('pool', ['matrix', 'rank', 'name']);
    expect(headers(generatePoolHTML(makePool(), {}, t), 'score-grid')).toEqual([
      '1',
      '2',
      'Rg',
      '#',
      'Tireur',
    ]);
    const unchecked = withColumns('pool', ['rank']);
    expect(templateColumns(unchecked, 'pool')).toEqual(['rank', 'name', 'matrix']);
  });

  it('poule : statistiques décochées par défaut, tireur et matrice en tête (#2726)', () => {
    const cols = buildDefaultColumns('pool');
    expect(cols.slice(0, 2).map(c => c.id)).toEqual(['name', 'matrix']);
    expect(cols.filter(c => c.visible).map(c => c.id)).toEqual(['name', 'matrix', 'signature']);
  });

  it('poule : éditeur sans colonne touches', () => {
    expect(buildDefaultColumns('pool').map(c => c.id)).not.toContain('touches');
    expect(buildDefaultColumns('tableau').map(c => c.id)).toContain('touches');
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
    // Tireur et matrice (obligatoires, #2726) ajoutés en tête ; le reste masqué à la fin
    expect(templateColumns(t, 'pool')).toEqual(['name', 'matrix', 'rank']);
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
