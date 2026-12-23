// @vitest-environment jsdom
/**
 * Écran des équipes et formule d'équipe (docs/adr/0044, Conséquences « écran des équipes :
 * phases générées, saisie du rang ») : rang d'entrée saisi par registerTeam et updateTeam,
 * tableau seul tiré depuis l'onglet Équipes, petite finale affichée, classement final lu dans
 * l'état (teams.finalRanking), remplaçant choisi (inFencerId). Écritures par le contrat
 * seulement (useTeamCompetition → useBpmClient). Moteur simulé.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';

vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));
vi.mock('../contexts/TranslationContext', async () => {
  const m = await import('../testUtils/i18nMock');
  return { useTranslation: m.useTranslation, translateStatic: m.frT };
});
const run = vi.fn();
const data = vi.hoisted(() => ({
  teams: [] as unknown[],
  poolMatches: [] as unknown[],
  tableauMatches: [] as unknown[],
  finalRanking: { rows: [] as Array<{ teamId: string; rank: number }>, provisional: true },
  tableauSeeds: [] as string[],
  tableauPlacement: undefined as string[] | undefined,
  withdrawn: {} as Record<string, { teamId: string; matchId: string; reason: string }>,
  classificationTables: [] as unknown[],
}));
vi.mock('../hooks/useTeamCompetition', () => ({
  useTeamCompetition: () => ({
    teams: data.teams,
    poolMatches: data.poolMatches,
    tableauMatches: data.tableauMatches,
    poolRanking: [],
    relayCards: {},
    teamCards: {},
    passivityCards: {},
    withdrawn: data.withdrawn,
    finalRanking: data.finalRanking,
    tableauSeeds: data.tableauSeeds,
    tableauPlacement: data.tableauPlacement,
    classificationTables: data.classificationTables,
    loading: false,
    run,
  }),
}));
vi.mock('../api/remoteApi', () => ({ useRemoteApi: () => ({}) }));
const pdf = vi.hoisted(() => ({
  exportTeamTableauToPDF: vi.fn(async () => {}),
  exportTeamRankingToPDF: vi.fn(async () => {}),
  exportTeamPoolsToPDF: vi.fn(async () => {}),
  exportTeamBookToPDF: vi.fn(async () => {}),
}));
vi.mock('../../shared/utils/pdfExport/teamPdf', () => pdf);
// Exports fédéraux (#1949) : résultats transmis espionnés
const federal = vi.hoisted(() => ({ fff: vi.fn() }));
vi.mock('../../shared/utils/fencerExport', async importOriginal => {
  const actual = await importOriginal<typeof import('../../shared/utils/fencerExport')>();
  return {
    ...actual,
    exportTeamResultsToFFF: federal.fff.mockImplementation(actual.exportTeamResultsToFFF),
  };
});
import { TeamManagerView, type TeamViewMode } from './TeamManagerView';
import { ConfirmProvider } from './ConfirmDialog';
import { ToastProvider } from './Toast';
import { frT } from '../testUtils/i18nMock';
import { BpmClientProvider } from '../api/BpmClientContext';
import { PlatformProvider } from '../platform/PlatformContext';
import { fakePlatform } from '../../shared/platform/testing';
import type { BpmClient } from '../../shared/api/client';
import type { Competition } from '../../shared/types';

const RULE = { starters: 3, reserves: 2, relayStep: 5, relayOrder: 'fie' };
const tableauOnly = {
  version: 2,
  phases: [
    {
      kind: 'tableau',
      id: 'tableau',
      maxScore: 45,
      timerSeconds: 180,
      thirdPlace: true,
      allPlaces: false,
    },
  ],
  general: { teamMatch: RULE },
};

const competition = (settings: Record<string, unknown> = {}) =>
  ({
    id: 'c1',
    title: 'Coupe',
    weapon: 'E',
    isTeamEvent: true,
    settings: { minTeamSize: 3, ...settings },
  }) as never as Competition;

const member = (team: string, k: number, isReserve = false) => ({
  fencerId: `${team}${k}`,
  fencerLastName: `${team.toUpperCase()}${k}`,
  fencerFirstName: '',
  teamOrder: k,
  isReserve,
});
const team = (id: string, name: string, ranking: number | null = null) => ({
  id,
  name,
  club: '',
  ranking,
  fencers: [1, 2, 3].map(k => member(id, k)).concat([member(id, 4, true), member(id, 5, true)]),
});
const bout = (matchId: string, order: number, a: string, b: string, finished = false) => ({
  id: `${matchId}-r${order}`,
  matchId,
  boutOrder: order,
  fencerAId: a,
  fencerBId: b,
  scoreA: finished ? 5 : 0,
  scoreB: 0,
  maxScore: 5,
  status: finished ? 'finished' : 'not_started',
  winnerId: null,
});
const tableauMatch = (id: string, round: number, position: number, a: string, b: string) => ({
  id,
  round,
  position,
  teamAId: a,
  teamBId: b,
  scoreBoutsA: 0,
  scoreBoutsB: 0,
  status: 'in_progress',
  winnerId: null,
  currentBoutIndex: 0,
  bouts: [bout(id, 1, `${a}1`, `${b}1`)],
});

const show = (view: TeamViewMode, settings: Record<string, unknown> = {}, onNavigate = vi.fn()) =>
  render(
    <ToastProvider>
      <ConfirmProvider>
        <TeamManagerView
          competition={competition(settings)}
          fencers={[]}
          view={view}
          onNavigate={onNavigate}
        />
      </ConfirmProvider>
    </ToastProvider>
  );

beforeEach(() => {
  run.mockReset();
  run.mockResolvedValue({ dryRun: false });
  data.teams = [team('ta', 'Alpha', 2), team('tb', 'Bravo')];
  data.poolMatches = [];
  data.tableauMatches = [];
  data.tableauPlacement = undefined;
  data.withdrawn = {};
  data.classificationTables = [];
  data.finalRanking = { rows: [], provisional: true };
  data.tableauSeeds = ['ta', 'tb'];
  Object.values(pdf).forEach(f => f.mockClear());
  Object.values(federal).forEach(f => f.mockClear());
});

describe('TeamManagerView — rang d’entrée (docs/adr/0044)', () => {
  it('inscription : rang facultatif transmis à registerTeam', async () => {
    show('teams');
    fireEvent.change(screen.getByPlaceholderText(frT('teamManager.team_name_ph')), {
      target: { value: 'Charlie' },
    });
    fireEvent.change(screen.getByLabelText(frT('teamManager.entry_rank')), {
      target: { value: '3' },
    });
    fireEvent.click(screen.getByRole('button', { name: frT('teamManager.create') }));
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith('registerTeam', {
        competitionId: 'c1',
        name: 'Charlie',
        ranking: 3,
      })
    );
  });

  it('rang affiché ; modifié par updateTeam, vidé : rang retiré (null)', async () => {
    show('teams');
    expect(screen.getByText(frT('teamManager.entry_rank_badge', { n: 2 }))).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Gérer' })[0]);
    const input = screen.getByLabelText(frT('teamManager.entry_rank'), {
      selector: '#rank-ta',
    });
    expect(input).toHaveValue(2);
    fireEvent.change(input, { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: frT('teamManager.entry_rank_save') }));
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith('updateTeam', {
        competitionId: 'c1',
        teamId: 'ta',
        ranking: 1,
      })
    );
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: frT('teamManager.entry_rank_save') }));
    await waitFor(() =>
      expect(run).toHaveBeenLastCalledWith('updateTeam', {
        competitionId: 'c1',
        teamId: 'ta',
        ranking: null,
      })
    );
  });
});

describe('TeamManagerView — phases de la formule d’équipe (docs/adr/0044)', () => {
  it('sans formule d’équipe : « Générer la poule », comme avant', () => {
    show('teams');
    expect(
      screen.getByRole('button', { name: frT('teamManager.generate_pool') })
    ).toBeInTheDocument();
  });

  it('tableau seul : le tableau se tire depuis l’onglet Équipes, puis s’affiche', async () => {
    const onNavigate = vi.fn();
    show('teams', { formula: tableauOnly }, onNavigate);
    expect(screen.queryByRole('button', { name: frT('teamManager.generate_pool') })).toBeNull();
    fireEvent.click(
      screen.getByRole('button', { name: frT('teams.tableauGenerate', { count: 2 }) })
    );
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith('generateTeamTableau', { competitionId: 'c1' })
    );
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('tableau'));
  });

  it('petite finale (case round 1, position 1) affichée après la finale', () => {
    data.teams = [
      team('ta', 'Alpha'),
      team('tb', 'Bravo'),
      team('tc', 'Charlie'),
      team('td', 'Delta'),
    ];
    data.tableauMatches = [
      tableauMatch('f', 1, 0, 'ta', 'tb'),
      tableauMatch('p', 1, 1, 'tc', 'td'),
    ];
    data.tableauSeeds = ['ta', 'tb', 'tc', 'td'];
    show('tableau', { formula: tableauOnly });
    const third = screen.getByTestId('team-third-place');
    expect(third).toHaveTextContent(frT('tableau.round_third_place'));
    expect(third).toHaveTextContent('Charlie');
    expect(third).toHaveTextContent('Delta');
  });

  it('classement final lu dans l’état (teams.finalRanking), jamais recalculé', () => {
    data.tableauMatches = [tableauMatch('f', 1, 0, 'ta', 'tb')];
    data.finalRanking = {
      rows: [
        { teamId: 'tb', rank: 1 },
        { teamId: 'ta', rank: 2 },
      ],
      provisional: false,
    };
    show('ranking', { formula: tableauOnly });
    const rows = within(screen.getByTestId('team-final-ranking')).getAllByRole('row');
    expect(rows.map(r => r.textContent)).toEqual(['1Bravo', '2Alpha']);
  });
});

describe('TeamManagerView — tableau tiré par le moteur (teams.tableauSeeds, docs/adr/0044)', () => {
  const five = () => [
    team('ta', 'Alpha'),
    team('tb', 'Bravo'),
    team('tc', 'Charlie'),
    team('td', 'Delta'),
    team('te', 'Echo'),
  ];
  const cutFormula = {
    ...tableauOnly,
    phases: [
      {
        kind: 'pool',
        id: 'pool-1',
        sizeMin: 3,
        sizeMax: 6,
        maxScore: 45,
        timerSeconds: 180,
        qualification: { mode: 'fixed_count', count: 4 },
        seeding: 'previous_round',
        boutOrder: 'fie',
      },
      tableauOnly.phases[0],
    ],
  };

  it('qualification qui coupe : 4 équipes au tableau sur 5, comme le moteur', async () => {
    data.teams = five();
    // Classement de poule : Echo 5e, coupée par la qualification (moteur)
    data.tableauSeeds = ['ta', 'tb', 'tc', 'td'];
    show('tableau', { formula: cutFormula });
    expect(
      screen.getByRole('button', { name: frT('teams.tableauGenerate', { count: 4 }) })
    ).toBeInTheDocument();
  });

  it('tableau tiré : tableau de 4 sans exempt, PDF sur les mêmes têtes de série', async () => {
    data.teams = five();
    data.tableauSeeds = ['ta', 'tb', 'tc', 'td'];
    data.tableauMatches = [
      tableauMatch('s1', 2, 0, 'ta', 'td'),
      tableauMatch('s2', 2, 1, 'tc', 'tb'),
    ];
    show('tableau', { formula: cutFormula });
    expect(screen.queryByText(/Echo/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: new RegExp(frT('teams.pdfExport')) }));
    await waitFor(() => expect(pdf.exportTeamTableauToPDF).toHaveBeenCalled());
    const [, seeds] = pdf.exportTeamTableauToPDF.mock.calls[0] as unknown as [
      unknown,
      Array<{ id: string }>,
    ];
    expect(seeds.map(x => x.id)).toEqual(['ta', 'tb', 'tc', 'td']);
  });

  it('tableau sans poule : têtes de série au rang d’entrée du moteur', async () => {
    data.teams = [team('ta', 'Alpha', 2), team('tb', 'Bravo', 1), team('tc', 'Charlie', 3)];
    data.tableauSeeds = ['tb', 'ta', 'tc'];
    data.tableauMatches = [tableauMatch('s2', 2, 1, 'tc', 'ta')];
    show('tableau', { formula: tableauOnly });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(frT('teams.pdfExport')) }));
    await waitFor(() => expect(pdf.exportTeamTableauToPDF).toHaveBeenCalled());
    const [, seeds] = pdf.exportTeamTableauToPDF.mock.calls[0] as unknown as [
      unknown,
      Array<{ id: string }>,
    ];
    expect(seeds.map(x => x.id)).toEqual(['tb', 'ta', 'tc']);
    // Tête de série 1 exempte au premier tour (tableau de 4)
    expect(screen.getAllByText(/Bravo/).length).toBeGreaterThan(0);
  });
});

describe('TeamManagerView — tableau tiré au sort (teams.tableauPlacement, docs/adr/0045)', () => {
  it('placement affiché et PDF : équipes par emplacement tiré, pas les têtes de série', async () => {
    data.teams = [team('ta', 'Alpha', 1), team('tb', 'Bravo', 2), team('tc', 'Charlie', 3)];
    data.tableauSeeds = ['ta', 'tb', 'tc'];
    data.tableauPlacement = ['tb', 'ta', 'tc'];
    data.tableauMatches = [tableauMatch('s2', 2, 1, 'tc', 'ta')];
    show('tableau', { formula: tableauOnly });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(frT('teams.pdfExport')) }));
    await waitFor(() => expect(pdf.exportTeamTableauToPDF).toHaveBeenCalled());
    const [, placed] = pdf.exportTeamTableauToPDF.mock.calls[
      pdf.exportTeamTableauToPDF.mock.calls.length - 1
    ] as unknown as [unknown, Array<{ id: string }>];
    expect(placed.map(x => x.id)).toEqual(['tb', 'ta', 'tc']);
  });
});

describe('TeamManagerView — mode, graine et PV du tableau d’équipes (docs/adr/0045)', () => {
  it('tableau sans poule tiré par paires : mode et graine affichés, PV imprimé par la plateforme', async () => {
    data.teams = [team('ta', 'Alpha', 1), team('tb', 'Bravo', 2), team('tc', 'Charlie')];
    data.tableauSeeds = ['ta', 'tb', 'tc'];
    data.tableauPlacement = ['tb', 'ta', 'tc'];
    data.tableauMatches = [tableauMatch('s2', 2, 1, 'tc', 'ta')];
    const state = {
      tableauDraw: {
        mode: 'pairs',
        seed: 31337,
        at: '2026-11-28T09:00:00.000Z',
        order: ['ta', 'tb', 'tc'],
      },
    };
    const client = { query: vi.fn(async () => ({ state })) } as unknown as BpmClient;
    const print = vi.fn(async (_html: string) => undefined);
    render(
      <PlatformProvider platform={fakePlatform({ over: { print } })}>
        <BpmClientProvider client={client}>
          <ToastProvider>
            <ConfirmProvider>
              <TeamManagerView
                competition={competition({ formula: tableauOnly })}
                fencers={[]}
                view="tableau"
                onNavigate={vi.fn()}
              />
            </ConfirmProvider>
          </ToastProvider>
        </BpmClientProvider>
      </PlatformProvider>
    );
    expect(await screen.findByTestId('tableau-draw-seed')).toHaveTextContent('31337');
    expect(screen.getByTestId('tableau-draw-mode')).toHaveTextContent(
      frT('tableauDraw.mode_pairs')
    );
    fireEvent.click(screen.getByTestId('tableau-draw-print'));
    await waitFor(() => expect(print).toHaveBeenCalled());
    const html = print.mock.calls[0][0];
    expect(html).toContain('31337');
    expect(html).toContain('Alpha');
    expect(html).toContain('Charlie');
    // Équipe sans rang saisi ni calculé : non classée, tirée au sort (ADR-0044 amendée)
    expect(html).toContain(frT('tableauDraw.note_unranked'));
  });
});

describe('TeamManagerView — PDF du classement lu dans l’état (teams.finalRanking, docs/adr/0044)', () => {
  it('PDF du classement : classement final du moteur, équipe coupée comprise', async () => {
    data.teams = [team('ta', 'Alpha'), team('tb', 'Bravo'), team('tc', 'Charlie')];
    data.tableauSeeds = ['ta', 'tb'];
    data.tableauMatches = [
      { ...tableauMatch('f', 1, 0, 'ta', 'tb'), status: 'finished', winnerId: 'tb' },
    ];
    data.finalRanking = {
      rows: [
        { teamId: 'tb', rank: 1 },
        { teamId: 'ta', rank: 2 },
        { teamId: 'tc', rank: 3 },
      ],
      provisional: false,
    };
    show('ranking', { formula: tableauOnly });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(frT('teams.pdfExport')) }));
    await waitFor(() => expect(pdf.exportTeamRankingToPDF).toHaveBeenCalled());
    const [, ranking] = pdf.exportTeamRankingToPDF.mock.calls[0] as unknown as [
      unknown,
      { rows: Array<{ rank: number; team: { id: string } }>; provisional: boolean },
    ];
    expect(ranking.rows.map(r => [r.rank, r.team.id])).toEqual([
      [1, 'tb'],
      [2, 'ta'],
      [3, 'tc'],
    ]);
    expect(ranking.provisional).toBe(false);
  });
});

describe('TeamManagerView — export fédéral lu dans l’état (teams.finalRanking, docs/adr/0044)', () => {
  it('FFF : classement final du moteur, équipe coupée comprise ; XML FFE et FIE : fichier du moteur', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    data.teams = [team('ta', 'Alpha'), team('tb', 'Bravo'), team('tc', 'Charlie')];
    data.tableauSeeds = ['ta', 'tb'];
    data.tableauMatches = [
      { ...tableauMatch('f', 1, 0, 'ta', 'tb'), status: 'finished', winnerId: 'tb' },
    ];
    // Ordre du moteur, différent de l'ordre des équipes et du tableau
    data.finalRanking = {
      rows: [
        { teamId: 'tb', rank: 1 },
        { teamId: 'ta', rank: 2 },
        { teamId: 'tc', rank: 3 },
      ],
      provisional: false,
    };
    // XML : fichier construit par le moteur (getResultsXml, docs/adr/0076 décision 5)
    const query = vi.fn(async () => ({ content: '<CompetitionParEquipes/>' }));
    render(
      <BpmClientProvider client={{ query } as unknown as BpmClient}>
        <ToastProvider>
          <ConfirmProvider>
            <TeamManagerView
              competition={competition({ formula: tableauOnly })}
              fencers={[]}
              view="ranking"
              onNavigate={vi.fn()}
            />
          </ConfirmProvider>
        </ToastProvider>
      </BpmClientProvider>
    );
    const expected = [
      [1, 'Bravo'],
      [2, 'Alpha'],
      [3, 'Charlie'],
    ];
    type Results = Array<{ rank: number; name: string }>;
    fireEvent.click(screen.getByRole('button', { name: frT('results.export_fff') }));
    await waitFor(() => expect(federal.fff).toHaveBeenCalled());
    const [, fffResults] = federal.fff.mock.calls[0] as [unknown, Results];
    expect(fffResults.map(r => [r.rank, r.name])).toEqual(expected);
    fireEvent.click(screen.getByRole('button', { name: frT('results.export_xml_ffe') }));
    await waitFor(() =>
      expect(query).toHaveBeenCalledWith('getResultsXml', { competitionId: 'c1', profile: 'ffe' })
    );
    fireEvent.click(screen.getByRole('button', { name: frT('results.export_xml_fie') }));
    await waitFor(() =>
      expect(query).toHaveBeenCalledWith('getResultsXml', { competitionId: 'c1', profile: 'fie' })
    );
  });
});

describe('TeamManagerView — remplaçant choisi (inFencerId, docs/adr/0044)', () => {
  it('deux remplaçants : celui qui entre se choisit', async () => {
    data.poolMatches = [
      {
        id: 'm1',
        poolNumber: 1,
        teamAId: 'ta',
        teamBId: 'tb',
        scoreBoutsA: 0,
        scoreBoutsB: 0,
        status: 'in_progress',
        winnerId: null,
        currentBoutIndex: 0,
        bouts: [bout('m1', 1, 'ta3', 'tb3'), bout('m1', 2, 'ta1', 'tb2')],
      },
    ];
    show('pool');
    fireEvent.click(screen.getByRole('button', { name: frT('teams.score') }));
    fireEvent.change(screen.getByLabelText(frT('teams.substituteOut', { team: 'Alpha' })), {
      target: { value: 'ta3' },
    });
    fireEvent.change(screen.getByLabelText(frT('teams.substituteIn', { team: 'Alpha' })), {
      target: { value: 'ta5' },
    });
    fireEvent.click(
      screen.getAllByRole('button', { name: new RegExp(frT('teams.substitute')) })[0]
    );
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith('substituteTeamFencer', {
        competitionId: 'c1',
        matchId: 'm1',
        teamId: 'ta',
        outFencerId: 'ta3',
        inFencerId: 'ta5',
      })
    );
  });

  it('case « Remplacement définitif » : final envoyé (o.99.6.b) ; remplaçant sortant : retour sans entrant choisi', async () => {
    data.poolMatches = [
      {
        id: 'm1',
        poolNumber: 1,
        teamAId: 'ta',
        teamBId: 'tb',
        scoreBoutsA: 0,
        scoreBoutsB: 0,
        status: 'in_progress',
        winnerId: null,
        currentBoutIndex: 0,
        bouts: [bout('m1', 1, 'ta3', 'tb3'), bout('m1', 2, 'ta4', 'tb2')],
      },
    ];
    show('pool');
    fireEvent.click(screen.getByRole('button', { name: frT('teams.score') }));
    const outSelect = screen.getByLabelText(frT('teams.substituteOut', { team: 'Alpha' }));
    fireEvent.change(outSelect, { target: { value: 'ta3' } });
    fireEvent.click(screen.getByLabelText(frT('teams.substituteFinal', { team: 'Alpha' })));
    fireEvent.click(
      screen.getAllByRole('button', { name: new RegExp(frT('teams.substitute')) })[0]
    );
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith('substituteTeamFencer', {
        competitionId: 'c1',
        matchId: 'm1',
        teamId: 'ta',
        outFencerId: 'ta3',
        final: true,
      })
    );
    // Remplaçant entré qui sort (retour du tireur remplacé, o.99.5.a) : pas de choix d'entrant
    fireEvent.change(outSelect, { target: { value: 'ta4' } });
    expect(
      screen.queryByLabelText(frT('teams.substituteIn', { team: 'Alpha' }))
    ).not.toBeInTheDocument();
  });
});

// ADR-0045 amendée le 2026-11-29 : choix du tirage, graine saisie, tirage manuel, rejouer
describe('TeamManagerView — tirage du tableau d’équipes : machine ou manuel (docs/adr/0045)', () => {
  const pairsOnly = {
    ...tableauOnly,
    phases: [{ ...tableauOnly.phases[0], draw: 'pairs' }],
  };
  const generate = () =>
    fireEvent.click(
      screen.getByRole('button', { name: frT('teams.tableauGenerate', { count: 2 }) })
    );

  it('vue Équipes : choix du tirage en tête, avec le bouton qui le valide, avant la liste', () => {
    show('teams', { formula: pairsOnly });
    const choice = screen.getByTestId('tableau-draw-choice');
    const buttons = screen.getAllByRole('button', {
      name: frT('teams.tableauGenerate', { count: 2 }),
    });
    // Un seul bouton « Générer le tableau », dans le cadre du choix
    expect(buttons).toHaveLength(1);
    expect(choice).toContainElement(buttons[0]);
    expect(buttons[0]).toHaveClass('btn', 'btn-primary');
    // Choix avant le formulaire de création et la liste des équipes
    const form = screen.getByPlaceholderText(frT('teamManager.team_name_ph'));
    expect(choice.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('graine saisie : transmise en seed à generateTeamTableau', async () => {
    show('teams', { formula: pairsOnly });
    fireEvent.change(screen.getByTestId('tableau-draw-seed-input'), { target: { value: '12' } });
    generate();
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith('generateTeamTableau', { competitionId: 'c1', seed: 12 })
    );
  });

  it('tirage manuel par paires : aperçu, un clic pour l’emplacement du haut, manualOrder envoyé', async () => {
    run.mockImplementation(async (_op: string, input: { dryRun?: boolean }) =>
      input.dryRun
        ? { draw: { mode: 'pairs', blocks: [{ emplacements: [1, 2], ids: ['ta', 'tb'] }] } }
        : { dryRun: false }
    );
    show('teams', { formula: pairsOnly });
    fireEvent.click(screen.getByTestId('tableau-draw-kind-manual'));
    fireEvent.click(await screen.findByTestId('tableau-draw-top-tb'));
    generate();
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith('generateTeamTableau', {
        competitionId: 'c1',
        manualOrder: ['tb', 'ta'],
      })
    );
  });

  const showDrawn = (played: boolean) => {
    data.tableauMatches = [
      played
        ? tableauMatch('s2', 1, 0, 'ta', 'tb')
        : { ...tableauMatch('s2', 1, 0, 'ta', 'tb'), status: 'not_started' },
    ];
    const state = { tableauDraw: { mode: 'pairs', seed: 31337, at: '', order: ['ta', 'tb'] } };
    const client = { query: vi.fn(async () => ({ state })) } as unknown as BpmClient;
    render(
      <PlatformProvider platform={fakePlatform()}>
        <BpmClientProvider client={client}>
          <ToastProvider>
            <ConfirmProvider>
              <TeamManagerView
                competition={competition({ formula: pairsOnly })}
                fencers={[]}
                view="tableau"
                onNavigate={vi.fn()}
              />
            </ConfirmProvider>
          </ToastProvider>
        </BpmClientProvider>
      </PlatformProvider>
    );
  };

  it('Rejouer avec cette graine, aucun relais joué : même graine, remplacement', async () => {
    showDrawn(false);
    fireEvent.click(await screen.findByTestId('tableau-draw-replay'));
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith('generateTeamTableau', {
        competitionId: 'c1',
        seed: 31337,
        replace: true,
      })
    );
  });

  it('Rejouer avec cette graine : grisé, avec infobulle, si une équipe est retirée sur le tableau ; un retrait en poule ne grise pas', async () => {
    data.withdrawn = { ta: { teamId: 'ta', matchId: 'pool-match', reason: 'abandon' } };
    showDrawn(true);
    expect(await screen.findByTestId('tableau-draw-replay')).not.toHaveAttribute('aria-disabled');
    cleanup();
    data.withdrawn = { ta: { teamId: 'ta', matchId: 's2', reason: 'exclusion' } };
    showDrawn(true);
    const button = await screen.findByTestId('tableau-draw-replay');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    // Raison lue comme description du bouton, resté atteignable au clavier (#2638)
    expect(button).toHaveAccessibleDescription(frT('tableauDraw.replay_blocked'));
    fireEvent.click(button);
    expect(run).not.toHaveBeenCalled();
  });

  it('Rejouer avec cette graine, relais joués : confirmation explicite d’abord', async () => {
    showDrawn(true);
    fireEvent.click(await screen.findByTestId('tableau-draw-replay'));
    expect(await screen.findByText(frT('tableauDraw.replay_confirm'))).toBeInTheDocument();
    expect(run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith('generateTeamTableau', {
        competitionId: 'c1',
        seed: 31337,
        replace: true,
      })
    );
  });
});

describe('TeamManagerView — tableaux de classement lus dans l’état (docs/adr/0046)', () => {
  it('« toutes les places » : tableaux affichés à l’écran et transmis au PDF du tableau', async () => {
    data.teams = ['ta', 'tb', 'tc', 'td'].map(id => team(id, id.toUpperCase()));
    data.tableauSeeds = ['ta', 'tb', 'tc', 'td'];
    data.tableauMatches = [
      tableauMatch('s1', 2, 0, 'ta', 'td'),
      tableauMatch('s2', 2, 1, 'tc', 'tb'),
    ];
    data.classificationTables = [
      {
        id: 'c1-c3',
        firstPlace: 3,
        size: 2,
        placement: ['tc', 'td'],
        source: { tableId: 'c1', round: 2 },
        matches: [tableauMatch('c1-c3-t1-0', 1, 0, 'tc', 'td')],
      },
    ];
    show('tableau', { formula: tableauOnly });
    const tables = screen.getAllByTestId('team-classification-table');
    expect(tables).toHaveLength(1);
    expect(tables[0]).toHaveTextContent('TC');
    expect(tables[0]).toHaveTextContent('TD');

    fireEvent.click(screen.getByRole('button', { name: new RegExp(frT('teams.pdfExport')) }));
    await waitFor(() => expect(pdf.exportTeamTableauToPDF).toHaveBeenCalled());
    const call = pdf.exportTeamTableauToPDF.mock.calls[0] as unknown as unknown[];
    expect(call[3]).toEqual(data.classificationTables);
  });
});

// ADR-0044 amendée le 2026-12-11 : « matchs à suivre », cible lue dans les relais figés
describe('TeamManagerView — cible et palier des relais (docs/adr/0044)', () => {
  const relays = (count: number, played: number) => ({
    id: 'm1',
    poolNumber: 1,
    round: 1,
    position: 0,
    teamAId: 'ta',
    teamBId: 'tb',
    scoreBoutsA: 0,
    scoreBoutsB: 0,
    status: 'in_progress',
    winnerId: null,
    currentBoutIndex: played,
    bouts: Array.from({ length: count }, (_, i) => bout('m1', i + 1, 'ta1', 'tb1', i < played)),
  });
  const formula = (teamMatch: Record<string, unknown>) => ({
    ...tableauOnly,
    general: { teamMatch: { ...RULE, relayOrder: 'rotation', ...teamMatch } },
  });
  const showAs = (view: TeamViewMode, weapon: string, settings: Record<string, unknown>) =>
    render(
      <ToastProvider>
        <ConfirmProvider>
          <TeamManagerView
            competition={{ ...competition(settings), weapon } as Competition}
            fencers={[]}
            view={view}
            onNavigate={vi.fn()}
          />
        </ConfirmProvider>
      </ToastProvider>
    );
  const openScoring = () =>
    fireEvent.click(screen.getByRole('button', { name: frT('teams.score') }));

  it('cible = palier × nombre de relais figés (12 × 5), pas celle de la formule actuelle', async () => {
    data.poolMatches = [relays(12, 9)];
    // Formule changée depuis la création : palier 4, 9 relais (cible 36)
    showAs('pool', 'C', { formula: formula({ relayStep: 4 }) });
    openScoring();
    // Relais 10 : palier 50, au-delà de 9 relais
    expect(screen.getByText('/50 · A10')).toBeInTheDocument();
    for (let i = 0; i < 5; i++) {
      const add = screen
        .getAllByRole('button', { name: frT('actions.add') })
        .filter(b => !(b as HTMLButtonElement).disabled);
      fireEvent.click(add[0]);
    }
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith(
        'recordRelayScore',
        { competitionId: 'c1', matchId: 'm1', relay: 10, scoreA: 5, scoreB: 0 },
        ['draw_needs_winner']
      )
    );
  });

  // Exception « points » : plafond affiché de la règle générale (palier 7), pas le palier figé (5)
  const laserPoints = {
    laserTeamMode: 'points',
    teamRelayStepSize: 7,
    formula: formula({ relayStep: 7 }),
  };

  it('Sabre Laser « points », poule : plafond affiché selon la règle générale', () => {
    data.poolMatches = [relays(4, 0)];
    showAs('pool', 'L', laserPoints);
    openScoring();
    expect(screen.getByText('/7 · A1')).toBeInTheDocument();
    expect(screen.getByText('/28 · A4')).toBeInTheDocument();
  });

  it('Sabre Laser « points », tableau : plafond affiché selon la règle générale', () => {
    data.tableauMatches = [relays(4, 0)];
    showAs('tableau', 'L', laserPoints);
    fireEvent.click(screen.getByTestId('team-tableau-view-toggle'));
    openScoring();
    expect(screen.getByText('/7 · A1')).toBeInTheDocument();
    expect(screen.getByText('/28 · A4')).toBeInTheDocument();
  });
});
