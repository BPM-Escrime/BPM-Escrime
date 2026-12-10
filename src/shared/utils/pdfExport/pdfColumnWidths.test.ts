/**
 * Tests - Largeur des colonnes des modèles PDF (#2475)
 */
import { describe, it, expect } from 'vitest';
import { generatePoolHTML } from './poolPdf';
import { generateTableauHTML, type TableauMatchForPDF } from './tableauPdf';
import { generateRankingHTML, withWidth } from './rankingPdf';
import { generateResultsHTML } from './resultsPdf';
import { generateTeamRankingHTML, type TeamFinalRankingView } from './teamPdf';
import {
  buildDefaultColumns,
  buildDefaultTemplate,
  columnWidth,
  templateColumnWidths,
  type PdfColumnDocType,
  type PdfTemplate,
} from '../../types/pdfTemplate.types';
import {
  FencerStatus,
  MatchStatus,
  type Fencer,
  type Match,
  type Pool,
  type PoolRanking,
} from '../../types';

const W = (mm: number) => `width:${mm}mm;min-width:${mm}mm;max-width:${mm}mm`;

const withWidths = (docType: PdfColumnDocType, widths: Record<string, number>): PdfTemplate => ({
  ...buildDefaultTemplate(docType),
  columns: buildDefaultColumns(docType).map(c =>
    widths[c.id] !== undefined ? { ...c, visible: true, width: widths[c.id] } : c
  ),
});

const fencer = (id: string, lastName: string) =>
  ({
    id,
    lastName,
    firstName: 'Jo',
    club: `Club ${lastName}`,
    status: FencerStatus.QUALIFIED,
  }) as unknown as Fencer;

describe('Largeur des colonnes (#2475)', () => {
  it('columnWidth : entier de 5 à 120 mm, sinon automatique', () => {
    expect(columnWidth(5)).toBe(5);
    expect(columnWidth(120)).toBe(120);
    expect(columnWidth(4)).toBeUndefined();
    expect(columnWidth(121)).toBeUndefined();
    expect(columnWidth(12.5)).toBeUndefined();
    expect(columnWidth('20')).toBeUndefined();
    expect(columnWidth(undefined)).toBeUndefined();
  });

  it('templateColumnWidths : largeurs valides du modèle de ce type seulement', () => {
    const t: PdfTemplate = {
      ...buildDefaultTemplate('pool'),
      columns: [
        { id: 'club', visible: true, order: 0, width: 30 },
        { id: 'rank', visible: true, order: 10, width: 500 },
      ],
    };
    expect(templateColumnWidths(t, 'pool')).toEqual({ club: 30 });
    expect(templateColumnWidths(t, 'tableau')).toEqual({});
    expect(templateColumnWidths(undefined, 'pool')).toEqual({});
  });

  it('poule : largeur sur l’en-tête de la colonne', () => {
    const a = fencer('a', 'Alpha');
    const b = fencer('b', 'Bravo');
    const pool = {
      id: 'p',
      number: 1,
      fencers: [a, b],
      matches: [
        {
          id: 'm',
          fencerA: a,
          fencerB: b,
          maxScore: 5,
          status: MatchStatus.NOT_STARTED,
        } as unknown as Match,
      ],
    } as unknown as Pool;
    const html = generatePoolHTML(pool, {}, withWidths('pool', { club: 25 }));
    expect(html).toContain(`<th class="stat-header" style="${W(25)}">Club</th>`);
    expect(generatePoolHTML(pool, { visibleColumns: ['club'] })).not.toContain(
      '<th class="stat-header" style='
    );
  });

  it('tableau : largeur du modèle sur la colonne, défaut sinon', () => {
    const m: TableauMatchForPDF = {
      id: 'd',
      round: 8,
      position: 1,
      fencerA: { id: 'a', lastName: 'Alpha' },
      fencerB: { id: 'b', lastName: 'Bravo' },
      scoreA: null,
      scoreB: null,
      winner: null,
      isBye: false,
    };
    const html = generateTableauHTML(
      [m],
      5,
      'T',
      undefined,
      withWidths('tableau', { signature: 60 })
    );
    expect(html).toContain('<col class="col-sig" style="width:60mm">');
    expect(html).toContain('<col class="col-score">');
  });

  it('classements : général, final et équipes', () => {
    const t = withWidths('ranking', { club: 40, rank: 15 });
    const r = [
      {
        fencer: fencer('a', 'Alpha'),
        rank: 1,
        victories: 1,
        matchesPlayed: 1,
        touchesScored: 5,
        touchesReceived: 0,
        index: 5,
      } as PoolRanking,
    ];
    const general = generateRankingHTML(r, 'T', false, ['rank', 'lastName', 'club'], undefined, t);
    expect(general).toContain(`<th style="text-align:left;${W(40)}">Club</th>`);
    expect(general).toContain(`<th style="width:10mm;${W(15)}">Rg</th>`);
    const final = generateResultsHTML(
      [{ rank: 1, fencer: fencer('a', 'Alpha') }],
      'T',
      undefined,
      t
    );
    expect(final).toContain(`<th style="text-align:left;${W(40)}">Club</th>`);
    const team = { id: 'A', name: 'Équipe A', club: 'Club A', fencers: [] };
    const view: TeamFinalRankingView = {
      rows: [{ rank: 1, team }] as TeamFinalRankingView['rows'],
      provisional: false,
    };
    const teams = generateTeamRankingHTML(
      { title: 'C', teams: [team], fencerName: id => id, templates: { ranking: t } },
      view
    );
    expect(teams).toContain(`<th style="text-align:left;${W(40)}">Club</th>`);
  });

  it('withWidth : chaque en-tête de la colonne (Quest : deux)', () => {
    expect(withWidth('<th>Quest</th><th style="color:red">Q/M</th>', 12)).toBe(
      `<th style="${W(12)}">Quest</th><th style="color:red;${W(12)}">Q/M</th>`
    );
  });
});
