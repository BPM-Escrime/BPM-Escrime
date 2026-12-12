import { describe, it, expect } from 'vitest';
import { generateRankingHTML } from './rankingPdf';
import { generateResultsHTML, type FinalResultForPDF } from './resultsPdf';
import {
  buildDefaultColumns,
  buildDefaultTemplate,
  templateColumns,
  type PdfTemplate,
} from '../../types/pdfTemplate.types';
import { FencerStatus, Gender, type Fencer, type PoolRanking } from '../../types';

const fencer = (id: string, lastName: string, extra: Partial<Fencer> = {}) =>
  ({
    id,
    lastName,
    firstName: 'Jo',
    club: `Club ${lastName}`,
    nationality: 'FRA',
    region: 'Bretagne',
    license: `L-${id}`,
    status: FencerStatus.QUALIFIED,
    ...extra,
  }) as unknown as Fencer;

const RANKING: PoolRanking[] = [
  {
    fencer: fencer('a', 'Alpha'),
    rank: 1,
    victories: 4,
    defeats: 1,
    matchesPlayed: 5,
    touchesScored: 24,
    touchesReceived: 12,
    index: 12,
    ratio: 0.8,
    questPoints: 9,
  } as PoolRanking,
];

const RESULTS: FinalResultForPDF[] = [
  { rank: 1, fencer: fencer('a', 'Alpha') },
  { rank: 2, fencer: fencer('b', 'Bravo'), eliminatedAt: 'Finale' },
];

const SCREEN = ['rank', 'lastName', 'firstName', 'club', 'victories', 'ratio', 'td', 'tr', 'index'];

const withColumns = (ids: string[]): PdfTemplate => ({
  ...buildDefaultTemplate('ranking'),
  columns: buildDefaultColumns('ranking').map(c => ({
    ...c,
    visible: ids.includes(c.id),
    order: ids.includes(c.id) ? ids.indexOf(c.id) : 100 + c.order,
  })),
});

const headers = (html: string) => {
  const head = html.slice(html.indexOf('<thead>'), html.indexOf('</thead>'));
  return [...head.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map(m => m[1]);
};

describe('Colonnes des PDF de classement (#2475)', () => {
  it('sans choix : classement général = colonnes de l’écran, ordre fixe', () => {
    const html = generateRankingHTML(RANKING, 'T', false, [...SCREEN].reverse());
    expect(headers(html)).toEqual([
      'Rg',
      'Nom',
      'Prénom',
      'Club',
      'V',
      'V/M',
      'TD',
      'TR',
      'Indice',
    ]);
    expect(headers(generateRankingHTML(RANKING, 'T', false, ['rank', 'lastName']))).toEqual([
      'Rg',
      'Nom',
    ]);
  });

  it('sans choix : classement final inchangé', () => {
    const html = generateResultsHTML(RESULTS, 'T', undefined, buildDefaultTemplate('ranking'));
    expect(headers(html)).toEqual(['Rg', 'Nom', 'Prénom', 'Club', 'Éliminé en']);
    expect(html).toContain('Finale');
  });

  it('classement général : ordre du modèle, colonnes de l’écran ignorées, « Éliminé en » absent', () => {
    const t = withColumns(['license', 'lastName', 'index', 'nation', 'matches', 'eliminatedAt']);
    const html = generateRankingHTML(RANKING, 'T', false, SCREEN, undefined, t);
    expect(headers(html)).toEqual(['Licence', 'Nom', 'Indice', 'Nation', 'M']);
    expect(html).toContain('<td style="text-align:center">L-a</td>');
    expect(html).toContain('<td style="text-align:center">5</td>');
  });

  it('classement final : seulement les colonnes qu’il connaît, dans l’ordre du modèle', () => {
    const t = withColumns(['eliminatedAt', 'victories', 'region', 'lastName', 'rank']);
    const html = generateResultsHTML(RESULTS, 'T', undefined, t);
    expect(headers(html)).toEqual(['Éliminé en', 'Région', 'Nom', 'Rg']);
    expect(html).toContain('Bretagne');
  });

  it('nom toujours imprimé, même décoché', () => {
    const t = withColumns(['rank']);
    expect(templateColumns(t, 'ranking')).toEqual(['rank', 'lastName']);
    expect(headers(generateResultsHTML(RESULTS, 'T', undefined, t))).toEqual(['Rg', 'Nom']);
  });

  it('Quest : deux colonnes en Sabre Laser seulement', () => {
    const t = withColumns(['lastName', 'quest']);
    expect(headers(generateRankingHTML(RANKING, 'T', true, SCREEN, undefined, t))).toEqual([
      'Nom',
      'Quest',
      'Q/M',
    ]);
    expect(headers(generateRankingHTML(RANKING, 'T', false, SCREEN, undefined, t))).toEqual([
      'Nom',
    ]);
  });

  it('données saisies échappées', () => {
    const r = [{ ...RANKING[0], fencer: fencer('x', '<b>X</b>', { club: 'A & B' }) }];
    const html = generateRankingHTML(r, 'T', false, SCREEN);
    expect(html).not.toContain('<b>X</b>');
    expect(html).toContain('&lt;B&gt;X&lt;/B&gt;');
    expect(html).toContain('A &amp; B');
  });

  it('sexe en toutes lettres : Homme, Dame, vide si mixte ou inconnu', () => {
    const t = withColumns(['lastName', 'gender']);
    const results: FinalResultForPDF[] = [
      { rank: 1, fencer: fencer('a', 'Alpha', { gender: Gender.MALE }) },
      { rank: 2, fencer: fencer('b', 'Bravo', { gender: Gender.FEMALE }) },
      { rank: 3, fencer: fencer('c', 'Charlie', { gender: Gender.MIXED }) },
      { rank: 4, fencer: fencer('d', 'Delta') },
    ];
    const html = generateResultsHTML(results, 'T', undefined, t);
    expect(headers(html)).toEqual(['Nom', 'Sexe']);
    const cells = [...html.matchAll(/<td style="text-align:center">([^<]*)<\/td>/g)].map(m => m[1]);
    expect(cells).toEqual(['Homme', 'Dame', '', '']);
    const r = [{ ...RANKING[0], fencer: fencer('b', 'Bravo', { gender: Gender.FEMALE }) }];
    expect(generateRankingHTML(r, 'T', false, SCREEN, undefined, t)).toContain(
      '<td style="text-align:center">Dame</td>'
    );
  });

  it('sexe masqué par défaut, proposé à la fin d’un ancien modèle', () => {
    expect(buildDefaultColumns('ranking').find(c => c.id === 'gender')?.visible).toBe(false);
    expect(
      headers(generateResultsHTML(RESULTS, 'T', undefined, buildDefaultTemplate('ranking')))
    ).not.toContain('Sexe');
  });

  it('modèle de poule ignoré par les classements', () => {
    const pool: PdfTemplate = {
      ...buildDefaultTemplate('pool'),
      columns: [{ id: 'rank', visible: true, order: 0 }],
    };
    expect(templateColumns(pool, 'ranking')).toBeUndefined();
    const html = generateResultsHTML(RESULTS, 'T', undefined, pool);
    expect(headers(html)).toEqual(['Rg', 'Nom', 'Prénom', 'Club', 'Éliminé en']);
  });
});
