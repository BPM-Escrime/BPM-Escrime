/**
 * Tests - PDF d'équipes mis en page par les modèles de l'individuel (#2475)
 */

import { describe, it, expect } from 'vitest';
import {
  generateTeamPoolsHTML,
  generateTeamRankingHTML,
  generateTeamTableauHTML,
  type TeamFinalRankingView,
  type TeamPdfOptions,
} from './teamPdf';
import {
  buildDefaultColumns,
  buildDefaultTemplate,
  type PdfTemplate,
} from '../../types/pdfTemplate.types';
import type { TeamMatchRow, TeamRow } from '../../domain/teams/team.types';

const team = (id: string): TeamRow => ({
  id,
  name: `Équipe ${id}`,
  club: `Club ${id}`,
  fencers: [1, 2].map(n => ({
    fencerId: `${id}${n}`,
    fencerLastName: `nom${id}${n}`,
    fencerFirstName: 'P',
    teamOrder: n,
    isReserve: false,
  })),
});

const TEAMS = ['A', 'B'].map(team);
const MATCH: TeamMatchRow = {
  id: 'm',
  poolNumber: 1,
  teamAId: 'A',
  teamBId: 'B',
  scoreBoutsA: 45,
  scoreBoutsB: 30,
  status: 'finished',
  winnerId: 'A',
  currentBoutIndex: 9,
  bouts: [],
};
const RANKING: TeamFinalRankingView = {
  rows: [
    { rank: 1, team: TEAMS[0] },
    { rank: 2, team: TEAMS[1] },
  ] as TeamFinalRankingView['rows'],
  provisional: false,
};

const opts = (templates?: TeamPdfOptions['templates'], logo?: string): TeamPdfOptions => ({
  title: 'Coupe',
  teams: TEAMS,
  fencerName: id => `Tireur ${id}`,
  templates,
  logo,
});

const styled = (docType: PdfTemplate['docType']): PdfTemplate => ({
  ...buildDefaultTemplate(docType),
  customTitle: `Titre ${docType}`,
  colors: { navy: '#112233', gold: '#445566', green: '#778899' },
});

const rankingWith = (ids: string[]): PdfTemplate => ({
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

describe('PDF d’équipes et modèles PDF (#2475)', () => {
  it('sans modèle : en-tête, barre, corps, pied ; classement rang, équipe, club, tireurs', () => {
    const html = generateTeamRankingHTML(opts(), RANKING);
    expect(html).toContain('<h1>Coupe</h1>');
    expect(html).toContain('class="gold-bar"');
    expect(html).toContain('class="doc-footer"');
    expect(html).not.toContain('<img class="doc-header-logo"');
    expect(headers(html)).toEqual(['Rg', 'Équipe', 'Club', 'Tireurs']);
    expect(html).toContain('NOMA1 P, NOMA2 P');
  });

  it('chaque document suit le modèle de son type : titre, couleurs, logo', () => {
    const templates = {
      pool: styled('pool'),
      tableau: styled('tableau'),
      ranking: styled('ranking'),
    };
    const o = opts(templates, 'data:image/png;base64,AAA');
    const pools = generateTeamPoolsHTML(o, [MATCH]);
    const tableau = generateTeamTableauHTML(o, TEAMS, [{ ...MATCH, round: 1, position: 0 }]);
    const ranking = generateTeamRankingHTML(o, RANKING);
    expect(pools).toContain('<h1>Titre pool</h1>');
    expect(tableau).toContain('<h1>Titre tableau</h1>');
    expect(ranking).toContain('<h1>Titre ranking</h1>');
    for (const html of [pools, tableau, ranking]) {
      expect(html).toContain('--navy: #112233;');
      expect(html).toContain('<img class="doc-header-logo" src="data:image/png;base64,AAA"');
    }
  });

  it('modèle d’un autre type ignoré', () => {
    const html = generateTeamPoolsHTML(opts({ pool: styled('ranking') }), [MATCH]);
    expect(html).toContain('<h1>Coupe</h1>');
    expect(html).not.toContain('--navy: #112233;');
  });

  it('sections masquées et ordre du modèle', () => {
    const t = buildDefaultTemplate('ranking');
    const elements = t.elements.map(e =>
      e.id === 'gold-bar' ? { ...e, visible: false } : e.id === 'footer' ? { ...e, order: -1 } : e
    );
    const html = generateTeamRankingHTML(opts({ ranking: { ...t, elements } }), RANKING);
    expect(html).not.toContain('class="gold-bar"');
    expect(html.indexOf('doc-footer')).toBeLessThan(html.indexOf('doc-header"'));
  });

  it('classement : colonnes du modèle connues des équipes, dans l’ordre, équipe toujours imprimée', () => {
    const html = generateTeamRankingHTML(
      opts({ ranking: rankingWith(['fencers', 'club', 'victories', 'eliminatedAt', 'rank']) }),
      RANKING
    );
    expect(headers(html)).toEqual(['Tireurs', 'Club', 'Rg', 'Équipe']);
  });

  it('classements individuels : colonne « tireurs » ignorée', async () => {
    const { generateResultsHTML } = await import('./resultsPdf');
    const html = generateResultsHTML(
      [{ rank: 1, fencer: { id: 'a', lastName: 'Alpha', firstName: 'Jo' } as never }],
      'T',
      undefined,
      rankingWith(['fencers', 'lastName'])
    );
    expect(headers(html)).toEqual(['Nom']);
  });

  it('données saisies échappées (titre du modèle, logo)', () => {
    const t = { ...styled('ranking'), customTitle: '<b>X</b>' };
    const html = generateTeamRankingHTML(opts({ ranking: t }, '"><script>'), RANKING);
    expect(html).not.toContain('<b>X</b>');
    expect(html).not.toContain('"><script>');
  });

  describe('score cible des relais (colonne « Cible »)', () => {
    const bout = (n: number) => ({
      id: `b${n}`,
      boutOrder: n,
      fencerAId: 'A1',
      fencerBId: 'B1',
      scoreA: 0,
      scoreB: 0,
      maxScore: 5,
      status: 'not_started',
      winnerId: null,
    });
    const relayMatch: TeamMatchRow = {
      ...MATCH,
      status: 'not_started',
      winnerId: null,
      bouts: [3, 1, 2].map(bout),
    };
    const rule = { mode: 'touches' as const, stepSize: 5, target: 45 };
    const withTarget = (docType: 'pool' | 'tableau', visible = true): PdfTemplate => ({
      ...buildDefaultTemplate(docType),
      columns: buildDefaultColumns(docType).map(c => (c.id === 'target' ? { ...c, visible } : c)),
    });
    const cells = (html: string) =>
      [
        ...html
          .slice(html.indexOf('class="relays"'))
          .matchAll(/<td class="c">(\d+)<\/td><td class="c">([^<]*)<\/td>/g),
      ].map(m => `${m[1]}:${m[2]}`);

    it('poules : cible de chaque relais, palier figé dans la rencontre', () => {
      const html = generateTeamPoolsHTML(
        { ...opts({ pool: withTarget('pool') }), relayRule: rule },
        [relayMatch]
      );
      expect(html).toContain('<th style="width:14mm">Cible</th>');
      expect(cells(html)).toEqual(['1:5', '2:10', '3:15']);
    });

    it('palier figé dans les relais, pas celui de la règle générale (ADR-0044)', () => {
      // Rencontre créée avec un palier de 4 ; réglages passés depuis à 10 (cible 90)
      const frozen: TeamMatchRow = {
        ...relayMatch,
        bouts: Array.from({ length: 9 }, (_, i) => ({ ...bout(i + 1), maxScore: 4 })),
      };
      const html = generateTeamPoolsHTML(
        {
          ...opts({ pool: withTarget('pool') }),
          relayRule: { mode: 'touches', stepSize: 10, target: 90 },
        },
        [frozen]
      );
      // Cible de la rencontre = palier × titulaires² = 4 × 9 = 36, au dernier relais
      expect(cells(html)).toEqual([
        '1:4',
        '2:8',
        '3:12',
        '4:16',
        '5:20',
        '6:24',
        '7:28',
        '8:32',
        '9:36',
      ]);
    });

    it('cible de la rencontre au dernier relais : palier × titulaires² (ADR-0044)', () => {
      const full: TeamMatchRow = {
        ...relayMatch,
        bouts: Array.from({ length: 9 }, (_, i) => bout(i + 1)),
      };
      const html = generateTeamPoolsHTML(
        { ...opts({ pool: withTarget('pool') }), relayRule: rule },
        [full]
      );
      expect(cells(html)[8]).toBe('9:45');
    });

    it('tableau : cible avec le modèle Tableau', () => {
      const html = generateTeamTableauHTML(
        { ...opts({ tableau: withTarget('tableau') }), relayRule: rule },
        TEAMS,
        [{ ...relayMatch, round: 1, position: 0 }]
      );
      expect(cells(html)).toEqual(['1:5', '2:10', '3:15']);
    });

    it('absente si non cochée, sans règle, en arène, en mode points ou avec le modèle d’un autre document', () => {
      const pools = (o: TeamPdfOptions) => generateTeamPoolsHTML(o, [relayMatch]);
      expect(
        pools({ ...opts({ pool: withTarget('pool', false) }), relayRule: rule })
      ).not.toContain('Cible');
      expect(pools(opts({ pool: withTarget('pool') }))).not.toContain('Cible');
      expect(
        pools({ ...opts({ pool: withTarget('pool') }), relayRule: rule, isLaserArena: true })
      ).not.toContain('Cible');
      // Sabre Laser en points : pas de palier figé lu (matchRelayCap), donc pas de cible
      expect(
        pools({ ...opts({ pool: withTarget('pool') }), relayRule: { ...rule, mode: 'points' } })
      ).not.toContain('Cible');
      expect(pools({ ...opts({ tableau: withTarget('tableau') }), relayRule: rule })).not.toContain(
        'Cible'
      );
    });

    it('feuilles individuelles : colonne ignorée', async () => {
      const { generateTableauHTML } = await import('./tableauPdf');
      const t = withTarget('tableau');
      const html = generateTableauHTML(
        [
          {
            id: 'd1',
            round: 8,
            position: 1,
            fencerA: { id: 'a', lastName: 'Alpha' },
            fencerB: { id: 'b', lastName: 'Bravo' },
            scoreA: null,
            scoreB: null,
            winner: null,
            isBye: false,
          },
        ],
        5,
        'T',
        undefined,
        t
      );
      expect(html).not.toContain('Cible');
      expect(html).not.toContain('<col class="">');
    });
  });
});
