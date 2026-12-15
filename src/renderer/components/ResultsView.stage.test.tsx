// @vitest-environment jsdom
/**
 * Résultats d'une épreuve à tableau arrêté (#2013 D2b, docs/adr/0037) : classement final
 * (rankAfterStages) et tableau clos repris par l'écran et par les exports CSV, XML, PDF du
 * classement et livret.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Competition, Fencer, Pool, PoolRanking } from '../../shared/types';
import { FencerStatus } from '../../shared/types';
import type { TableauMatch } from '../../shared/domain/tableau/tableauTypes';
import { rankAfterStages, type TableauStageRecord } from '../../shared/domain/tableau/tableauStage';

const { xml, rankingPdf, fullPdf } = vi.hoisted(() => ({
  xml: vi.fn((..._args: unknown[]) => '<xml/>'),
  rankingPdf: vi.fn(async (..._args: unknown[]) => undefined),
  fullPdf: vi.fn(async (..._args: unknown[]) => undefined),
}));
vi.mock('../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('../api/BpmClientContext', () => ({ useBpmClient: () => ({ call: vi.fn() }) }));
vi.mock('./Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../features/pdfTemplates/hooks/usePdfTemplateStore', () => ({
  usePdfTemplateStore: (sel: (s: unknown) => unknown) => sel({ templates: {} }),
}));
vi.mock('../../shared/utils/multiFormatExport', async importOriginal => ({
  exportResultsXMLFFE: xml,
  withTableauMaxScore: (
    await importOriginal<typeof import('../../shared/utils/multiFormatExport')>()
  ).withTableauMaxScore,
}));
vi.mock('../../shared/utils/pdfExport', () => ({
  exportResultsToPDF: rankingPdf,
  exportFullCompetitionPDF: fullPdf,
}));
vi.mock('./results/resultsExportData', () => ({
  loadExportFencers: async () => [],
  loadExportState: async () => ({ pools: [], tableauMatches: [] }),
  loadExportPoolSignatures: async () => ({}),
  loadExportTableauSignatures: async () => ({}),
}));

import ResultsView from './ResultsView';

const fencer = (id: string): Fencer =>
  ({ id, lastName: id, firstName: id, club: '', status: FencerStatus.CHECKED_IN }) as Fencer;
const [A, B, C, D] = ['A', 'B', 'C', 'D'].map(fencer);
const match = (a: Fencer, b: Fencer, winner: Fencer, seeds: [number, number]): TableauMatch => ({
  id: `${a.id}-${b.id}`,
  round: 4,
  position: 1,
  fencerA: a,
  fencerB: b,
  scoreA: 15,
  scoreB: 7,
  winner,
  isBye: false,
  seedA: seeds[0],
  seedB: seeds[1],
});
// Tableau de 4 arrêté à 2 : A et B restent, C et D éliminés au tableau de 4
const stage: TableauStageRecord = {
  kind: 'tableau',
  stopAt: 2,
  matches: [match(A, D, A, [1, 4]), match(B, C, B, [2, 3])],
  eliminated: [
    { fencerId: C.id, round: 4, seed: 3 },
    { fencerId: D.id, round: 4, seed: 4 },
  ],
};
// Classement des tours : poule finale (B devant A), puis tour d'avant le tableau
const merged = [B, A, D, C].map((f, i) => ({ fencer: f, rank: i + 1 }) as PoolRanking);
const staged = rankAfterStages(merged, [stage]);

const view = (extra: Partial<React.ComponentProps<typeof ResultsView>> = {}) =>
  render(
    <ResultsView
      competition={{ id: 'c', title: 'Arrêt' } as Competition}
      poolRanking={staged.ranking}
      stageEliminatedAt={staged.eliminatedAt}
      finalResults={[]}
      fencers={[A, B, C, D]}
      pools={[]}
      tableauMatches={stage.matches}
      consolationBrackets={[]}
      isLaserSabre={false}
      {...extra}
    />
  );

const exportMenu = (item: string) => {
  fireEvent.click(screen.getByRole('button', { name: /menu\.export/ }));
  fireEvent.click(screen.getByRole('menuitem', { name: item }));
};

describe('Résultats après un tableau arrêté (ADR-0037)', () => {
  it('écran : restants, puis éliminés du tableau « Tableau de 4 »', () => {
    view();
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.map(r => r.textContent)).toEqual([
      expect.stringMatching(/1.*B.*Poules/),
      expect.stringMatching(/2.*A.*Poules/),
      expect.stringMatching(/3.*C.*Tableau de 4/),
      expect.stringMatching(/4.*D.*Tableau de 4/),
    ]);
  });

  it('CSV : même classement et même libellé', async () => {
    let csv = '';
    const create = vi.fn((b: Blob) => {
      void b.text().then(t => (csv = t));
      return 'blob:x';
    });
    Object.assign(URL, { createObjectURL: create });
    view();
    exportMenu('results.export_csv');
    await waitFor(() => expect(csv).not.toBe(''));
    const lines = csv.split('\n').slice(1);
    expect(lines.map(l => l.split(';')[1])).toEqual(['B', 'A', 'C', 'D']);
    expect(lines[2]).toContain('Tableau de 4');
  });

  it('XML FFE : classement final et tableau clos', () => {
    Object.assign(URL, { createObjectURL: () => 'blob:x' });
    view();
    exportMenu('results.export_xml_ffe');
    const [, ranking, finals, , matches] = xml.mock.calls[0] as [
      unknown,
      PoolRanking[],
      Array<{ fencer: Fencer; eliminatedAt: string }>,
      unknown,
      TableauMatch[],
    ];
    expect(ranking).toBe(staged.ranking);
    expect(finals.map(r => [r.fencer.id, r.eliminatedAt])).toEqual([
      ['B', 'Poules'],
      ['A', 'Poules'],
      ['C', 'Tableau de 4'],
      ['D', 'Tableau de 4'],
    ]);
    expect(matches).toBe(stage.matches);
  });

  it('XML : tour courant en poules, tours clos et entrants du tableau arrêté en options (#1957)', () => {
    Object.assign(URL, { createObjectURL: () => 'blob:x' });
    const round1 = [{ id: 'p1', fencers: [A, B, C, D] }] as unknown as Pool[];
    const round2 = [{ id: 'p2', fencers: [A, B] }] as unknown as Pool[];
    view({
      pools: [...round1, ...round2],
      poolRounds: [round1, round2],
      stageEntrantIds: [A.id, B.id, C.id, D.id],
    });
    exportMenu('results.export_xml_ffe');
    const call = xml.mock.calls[0] as unknown[];
    expect(call[3]).toBe(round2);
    expect(call[8]).toEqual({
      profile: 'ffe',
      previousPoolRounds: [round1],
      stageEntrantIds: [A.id, B.id, C.id, D.id],
    });
  });

  it('XML : tableau de l’export à part (xmlTableauMatches), tableau des résultats inchangé (#1957)', () => {
    Object.assign(URL, { createObjectURL: () => 'blob:x' });
    const first = view({ xmlTableauMatches: [] });
    exportMenu('results.export_xml_ffe');
    expect((xml.mock.calls[0] as unknown[])[4]).toEqual([]);
    first.unmount();
    xml.mockClear();
    view();
    exportMenu('results.export_xml_ffe');
    expect((xml.mock.calls[0] as unknown[])[4]).toEqual(stage.matches);
  });

  it('XML (FIE) : mêmes données, profil fie (docs/adr/0076)', () => {
    Object.assign(URL, { createObjectURL: () => 'blob:x' });
    view();
    exportMenu('results.export_xml_ffe');
    exportMenu('results.export_xml_fie');
    const ffe = xml.mock.calls[0] as unknown[];
    const fie = xml.mock.calls[1] as unknown[];
    expect(ffe[8]).toMatchObject({ profile: 'ffe' });
    expect(fie[8]).toMatchObject({ profile: 'fie' });
    expect(fie.slice(0, 8)).toEqual(ffe.slice(0, 8));
    // Mêmes tours de poules dans les deux profils (#1957)
    const { profile: _f, ...rounds } = fie[8] as Record<string, unknown>;
    const { profile: _e, ...roundsFfe } = ffe[8] as Record<string, unknown>;
    expect(rounds).toEqual(roundsFfe);
  });

  it('XML FFE : score cible du tableau (ScoreMax) sur le tableau principal et les tableaux de classement (#1957)', () => {
    Object.assign(URL, { createObjectURL: () => 'blob:x' });
    const bracket = {
      id: 'c5',
      name: 'Tableau 5-8',
      firstPlace: 5,
      matches: [match(C, D, C, [3, 4])],
      size: 2,
      isComplete: true,
      sourceRound: 4,
      parentBracketId: 'main',
    };
    view({ tableMaxScore: 10, consolationBrackets: [bracket] });
    exportMenu('results.export_xml_ffe');
    const call = xml.mock.calls[0] as unknown as [
      unknown,
      unknown,
      unknown,
      unknown,
      TableauMatch[],
      unknown,
      unknown,
      Array<{ id: string; matches: Array<TableauMatch & { maxScore?: number }> }>,
    ];
    expect(call[4].map((m: TableauMatch & { maxScore?: number }) => m.maxScore)).toEqual([10, 10]);
    expect(call[7].map(b => [b.id, b.matches[0].maxScore])).toEqual([['c5', 10]]);
  });

  it('PDF du classement et livret : classement final, tableau clos', async () => {
    view();
    exportMenu('results.export_pdf_ranking');
    await waitFor(() => expect(rankingPdf).toHaveBeenCalled());
    const rows = rankingPdf.mock.calls[0][0] as Array<{ fencer: Fencer }>;
    expect(rows.map(r => r.fencer.id)).toEqual(['B', 'A', 'C', 'D']);

    exportMenu('results.export_pdf_full_signed');
    fireEvent.click(screen.getByRole('button', { name: 'results.book_generate' }));
    await waitFor(() => expect(fullPdf).toHaveBeenCalled());
    const book = fullPdf.mock.calls[0][0] as { tableauMatches: TableauMatch[] };
    expect(book.tableauMatches).toBe(stage.matches);
  });
});

describe('Résultats : tableau préliminaire clos suivi d’un tableau (ADR-0037 amendée)', () => {
  it('livret : tableau en cours, puis le préliminaire clos', async () => {
    fullPdf.mockClear();
    const final = [match(A, B, A, [1, 2])];
    render(
      <ResultsView
        competition={{ id: 'c', title: 'Préliminaire' } as Competition}
        poolRanking={staged.ranking}
        finalResults={[]}
        fencers={[A, B, C, D]}
        pools={[]}
        tableauMatches={final}
        consolationBrackets={[]}
        closedTableaux={[{ id: 'stage-1', name: 'Tableau (clos)', matches: stage.matches }]}
        isLaserSabre={false}
      />
    );
    exportMenu('results.export_pdf_full_signed');
    fireEvent.click(screen.getByRole('button', { name: 'results.book_generate' }));
    await waitFor(() => expect(fullPdf).toHaveBeenCalled());
    const book = fullPdf.mock.calls[0][0] as {
      tableauMatches: TableauMatch[];
      consolationBrackets: Array<{ name: string; matches: TableauMatch[] }>;
    };
    expect(book.tableauMatches).toBe(final);
    expect(book.consolationBrackets).toEqual([
      { id: 'stage-1', name: 'Tableau (clos)', matches: stage.matches },
    ]);
  });
});

describe('Origine du classement (#2740)', () => {
  const settings = {
    formula: {
      version: 2,
      general: {},
      phases: [
        {
          kind: 'pool',
          id: 'pool-1',
          sizeMin: 5,
          sizeMax: 7,
          maxScore: 5,
          timerSeconds: 180,
          qualification: { mode: 'percentage', percentage: 80 },
          seeding: 'previous_round',
          boutOrder: 'fie',
        },
        {
          kind: 'pool',
          id: 'pool-2',
          sizeMin: 5,
          sizeMax: 7,
          maxScore: 5,
          timerSeconds: 180,
          qualification: { mode: 'percentage', percentage: 80 },
          seeding: 'previous_round',
          boutOrder: 'fie',
          ranking: 'cumulative',
        },
        {
          kind: 'tableau',
          id: 'tableau-1',
          maxScore: 15,
          timerSeconds: 540,
          thirdPlace: false,
          allPlaces: false,
        },
      ],
    },
  };

  it('écran : encadré tiré de la formule ; PDF, impression et livret : mêmes lignes', async () => {
    rankingPdf.mockClear();
    fullPdf.mockClear();
    view({
      competition: {
        id: 'c',
        title: 'Cumul',
        weapon: 'E',
        category: 6,
        settings,
      } as unknown as Competition,
    });
    const note = screen.getByTestId('ranking-origin');
    expect(note).toHaveTextContent('pdf.ranking_origin_title');
    expect(note.querySelectorAll('li')).toHaveLength(4);
    expect(note).toHaveTextContent('pdf.ranking_origin_round_eliminated_cumul');

    exportMenu('results.export_pdf_ranking');
    await waitFor(() => expect(rankingPdf).toHaveBeenCalled());
    const origin = rankingPdf.mock.calls[0][5] as Array<{ kind: string; cumulative?: boolean }>;
    expect(origin.map(l => l.kind)).toEqual(['tableau', 'tableau_ties', 'pools', 'pools']);
    expect(origin[2].cumulative).toBe(true);

    exportMenu('results.export_pdf_full_signed');
    fireEvent.click(screen.getByRole('button', { name: 'results.book_generate' }));
    await waitFor(() => expect(fullPdf).toHaveBeenCalled());
    expect(
      (fullPdf.mock.calls[0][0] as { finalResultsOrigin: unknown }).finalResultsOrigin
    ).toEqual(origin);
    // Classement provisoire du livret : classement général des poules, tous les tours (#2746)
    const general = (fullPdf.mock.calls[0][0] as { overallRankingOrigin: typeof origin })
      .overallRankingOrigin;
    expect(general.map(l => [l.kind, l.cumulative])).toEqual([
      ['pools', true],
      ['pools', false],
    ]);
  });

  it('écran : un exclu au classement ajoute la ligne des exclus (ADR-0043, F4d)', () => {
    const excluded = { ...D, status: FencerStatus.EXCLUDED };
    view({
      competition: {
        id: 'c',
        title: 'X',
        weapon: 'E',
        category: 6,
        settings,
      } as unknown as Competition,
      fencers: [A, B, C, excluded],
    });
    expect(screen.getByTestId('ranking-origin')).toHaveTextContent('pdf.ranking_origin_excluded');
  });
});
