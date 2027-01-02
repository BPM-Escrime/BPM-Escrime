// @vitest-environment jsdom
/**
 * Écran artistique (docs/adr/0088) : client du contrat, aucune règle de calcul ; aiguillage de
 * l'épreuve selon son journal ; clés de traduction présentes.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, render, screen, fireEvent, waitFor, renderHook } from '@testing-library/react';
import fr from '../../locales/fr.json';
import { PERFORMANCE_STATUSES } from '../../../shared/domain/artistic/performanceStatus';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: { n?: number }) => (k === 'artistic.ballots_closed' ? `${k}:${p?.n}` : k),
  }),
}));

const EMPTY_BALLOT = { ballotVersion: 0, phrases: [], criteria: {} };
const run = vi.fn(async () => ({}));
const useArtisticState = vi.fn();
const useIsArtistic = vi.fn();
const useArtisticTiming = vi.fn();
const useArtisticDeliberation = vi.fn();
vi.mock('../../hooks/useArtisticState', () => ({
  useArtisticState: (...a: unknown[]) => useArtisticState(...a),
  useIsArtistic: (...a: unknown[]) => useIsArtistic(...a),
  useArtisticSeat: () => ({ kind: 'station', judgeId: null, president: false }),
  useArtisticBallot: () => EMPTY_BALLOT,
  useArtisticDeliberation: (...a: unknown[]) => useArtisticDeliberation(...a),
  useArtisticTiming: (...a: unknown[]) => useArtisticTiming(...a),
}));
const journal = vi.hoisted(() => ({
  events: [] as object[],
  client: {
    query: vi.fn(),
    call: vi.fn(async () => undefined),
    subscribe: vi.fn(() => () => undefined),
  },
}));
journal.client.query.mockImplementation(async (name: string) =>
  name === 'getCompetitionEvents' ? { revision: 3, events: journal.events } : undefined
);
vi.mock('../../api/BpmClientContext', () => ({ useBpmClient: () => journal.client }));
const openDataFile = vi.fn();
const openDataFiles = vi.fn();
const saveDataFile = vi.fn(async () => true);
vi.mock('../../api/filesApi', () => ({
  DATA_FILE_FILTERS: { chore: [], csv: ['csv'], xlsx: ['xlsx'], json: ['json'] },
  useFilesApi: () => ({}),
  openDataFile: (...a: unknown[]) => openDataFile(...a),
  openDataFiles: (...a: unknown[]) => openDataFiles(...a),
  saveDataFile: (...a: unknown[]) => (saveDataFile as (...x: unknown[]) => unknown)(...a),
}));
const resultsFile = vi.fn();
const reportData = vi.fn();
const printArtisticHTML = vi.fn(async () => undefined);
const exportArtisticToPDF = vi.fn(async () => undefined);
const saveArtisticHTML = vi.fn(async () => undefined);
const outputArtisticBook = vi.fn(async (..._a: unknown[]) => undefined);
vi.mock('../../../shared/utils/pdfExport/artisticPdf', () => ({
  printArtisticHTML: (...a: unknown[]) => (printArtisticHTML as (...x: unknown[]) => unknown)(...a),
  exportArtisticToPDF: (...a: unknown[]) =>
    (exportArtisticToPDF as (...x: unknown[]) => unknown)(...a),
  saveArtisticHTML: (...a: unknown[]) => (saveArtisticHTML as (...x: unknown[]) => unknown)(...a),
  outputArtisticBook: (...a: unknown[]) => outputArtisticBook(...a),
}));
vi.mock('../Skeleton', () => ({ CompetitionViewSkeleton: () => <div>skeleton</div> }));

import ArtisticView from './ArtisticView';
import { useChoreImport } from './choreImport';
import { formsText } from './choreImport';
import { programLabel } from './kataLabels';
import ArtisticGate from './ArtisticGate';
import { getPhaseTargets, selectPhase } from '../competition/phaseRegistry';
import { ARTISTIC_EVENT } from '../../../shared/domain/artistic/artisticState';

const competition = { id: 'c1', title: 'Chorégraphies' } as never;

const tabStep = (tab: string) =>
  screen
    .getByText(`artistic.tab_${tab}`, { selector: '.phase-step-label' })
    .closest('.phase-step')!;
const goTab = (tab: string) => fireEvent.click(tabStep(tab));
const renderOn = (tab: string) => {
  const view = render(<ArtisticView competition={competition} />);
  goTab(tab);
  return view;
};

const perf = (over: object = {}) => ({
  performanceId: 'p1',
  title: 'Duel des sabres',
  order: 1,
  fencerIds: [],
  status: 'planned',
  nextStatus: 'called',
  ballots: [],
  penalties: [],
  score: { status: 'complete', final: 25, penalty: 1, judges: [], dropped: [] },
  ...over,
});

const stateOf = (over: object = {}) => ({
  accounts: [] as { accountId: string; login: string }[],
  state: {
    profile: { profileId: 'laser-asl-ffe-2026-2027' },
    jury: { judgeIds: ['J1', 'J2'], presidentId: 'J1' },
    performances: [perf()],
    ranking: [{ id: 'p1', rank: 1, final: 25, juryRequired: false }],
    ...over,
  },
  profiles: [
    {
      id: 'laser-asl-ffe-2026-2027',
      label: 'Laser 2026-2027',
      programs: ['single'],
      artisticCriteria: ['story', 'scenography', 'space', 'harmony', 'interpretation'],
      difficultyCoefficients: { simple: 0.8, complex: 0.9, advanced: 1 },
      phraseMax: 10,
      artisticCriterionMax: 10,
      unconfirmed: ['extremes_removal'],
    },
  ],
  run,
  resultsFile,
  reportData,
});

beforeEach(() => {
  run.mockClear();
  useArtisticState.mockReturnValue(stateOf());
  useArtisticTiming.mockReturnValue({ timing: null, clockOffset: 0 });
  useArtisticDeliberation.mockReturnValue(null);
});

describe('ArtisticView : liaison des juges aux comptes (ADR-0097 § 5)', () => {
  const accounts = [
    { accountId: 'a1', login: 'juge1' },
    { accountId: 'a2', login: 'juge2' },
  ];

  it('sans compte du réseau : aucun sélecteur, la composition reste inchangée', () => {
    run.mockClear();
    useArtisticState.mockReturnValue(stateOf({ jury: null }));
    renderOn('pairing');
    expect(screen.queryByLabelText('artistic.judge_account J1')).toBeNull();
    fireEvent.click(screen.getByText('artistic.compose_jury'));
    expect(run).toHaveBeenCalledWith('composeArtisticJury', {
      competitionId: 'c1',
      judgeIds: ['J1', 'J2', 'J3', 'J4', 'J5'],
      presidentId: 'J1',
    });
  });

  it('un compte choisi pour un juge est transmis, et ne peut l’être pour deux juges', () => {
    run.mockClear();
    useArtisticState.mockReturnValue({ ...stateOf(), accounts });
    renderOn('pairing');
    fireEvent.change(screen.getByLabelText('artistic.judge_account J1'), {
      target: { value: 'a1' },
    });
    const second = screen.getByLabelText('artistic.judge_account J2') as HTMLSelectElement;
    const taken = Array.from(second.options).find(o => o.value === 'a1');
    expect(taken?.disabled).toBe(true);
    fireEvent.change(second, { target: { value: 'a2' } });
    fireEvent.click(screen.getByText('artistic.compose_jury'));
    expect(run).toHaveBeenCalledWith(
      'composeArtisticJury',
      expect.objectContaining({
        accounts: [
          { judgeId: 'J1', accountId: 'a1' },
          { judgeId: 'J2', accountId: 'a2' },
        ],
      })
    );
  });

  it('le jury en place affiche le login du compte lié', () => {
    useArtisticState.mockReturnValue({
      ...stateOf({
        jury: {
          judgeIds: ['J1', 'J2'],
          presidentId: 'J1',
          accounts: [{ judgeId: 'J2', accountId: 'a2' }],
        },
      }),
      accounts,
    });
    renderOn('pairing');
    expect(screen.getByText(/juge2/, { selector: 'small' })).toBeInTheDocument();
  });
});

describe('ArtisticView : export des résultats', () => {
  it('demande le fichier au contrat avec la portée choisie puis l’enregistre', async () => {
    resultsFile.mockResolvedValue({ fileName: 'r.csv', content: 'YQ==' });
    renderOn('results');
    fireEvent.click(screen.getByText('artistic.export_csv'));
    await waitFor(() => expect(resultsFile).toHaveBeenCalledWith('csv', 'validated'));
    await waitFor(() => expect(saveDataFile).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText('artistic.export_scope'), {
      target: { value: 'published' },
    });
    fireEvent.click(screen.getByText('artistic.export_json'));
    await waitFor(() => expect(resultsFile).toHaveBeenLastCalledWith('json', 'published'));
  });

  it.each([
    ['csv', 'csv'],
    ['csv_detail', 'csv'],
    ['xlsx', 'xlsx'],
    ['xlsx_detail', 'xlsx'],
    ['json', 'json'],
  ])(
    'format %s : demandé au contrat, filtre « %s » (docs/adr/0128 § 4)',
    async (format, filter) => {
      saveDataFile.mockClear();
      const file = { fileName: 'r', content: 'YQ==' };
      resultsFile.mockResolvedValue(file);
      renderOn('results');
      fireEvent.click(screen.getByText(`artistic.export_${format}`));
      await waitFor(() =>
        expect(saveDataFile).toHaveBeenCalledWith(expect.anything(), file, {
          title: `artistic.export_${format}`,
          filters: [filter],
        })
      );
      expect(resultsFile).toHaveBeenLastCalledWith(format, 'validated');
    }
  );

  it('tireurs et .bpm près du classement ; ni centre d’export ni éditeur de modèles (docs/adr/0128 § 3, § 5)', () => {
    renderOn('results');
    const outputs = screen.getByText('competition.save_progress_bpm').closest('.artistic-outputs');
    expect(outputs).toContainElement(screen.getByText('artistic.export_csv'));
    expect(outputs).toContainElement(screen.getByText('privacy.export_warning'));
    fireEvent.click(screen.getByText('competition.save_progress_bpm'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('exportCenter.title')).toBeNull();
    expect(screen.queryByText(/template/i)).toBeNull();
  });

  it('refus du contrat : rien n’est enregistré', async () => {
    saveDataFile.mockClear();
    resultsFile.mockResolvedValue(null);
    renderOn('results');
    fireEvent.click(screen.getByText('artistic.export_csv_detail'));
    await waitFor(() => expect(resultsFile).toHaveBeenCalled());
    expect(saveDataFile).not.toHaveBeenCalled();
  });
});

describe('ArtisticView : feuilles imprimées et PDF', () => {
  it('imprime et exporte la feuille choisie, avec la portée choisie', async () => {
    const data = { competitionTitle: 'C', rows: [] };
    reportData.mockResolvedValue(data);
    renderOn('results');
    fireEvent.click(screen.getByText('artistic.sheet_print'));
    await waitFor(() => expect(reportData).toHaveBeenCalledWith('validated'));
    await waitFor(() =>
      expect(printArtisticHTML).toHaveBeenCalledWith('ranking', data, expect.any(Object))
    );
    fireEvent.change(screen.getByLabelText('artistic.sheet_kind'), {
      target: { value: 'deliberation' },
    });
    fireEvent.change(screen.getByLabelText('artistic.export_scope'), {
      target: { value: 'published' },
    });
    fireEvent.click(screen.getByText('artistic.sheet_pdf'));
    await waitFor(() => expect(reportData).toHaveBeenLastCalledWith('published'));
    await waitFor(() =>
      expect(exportArtisticToPDF).toHaveBeenCalledWith('deliberation', data, expect.any(Object))
    );
    const opts = exportArtisticToPDF.mock.calls[0] as unknown as [
      string,
      unknown,
      { reasonLabel: (c: string) => string; programLabel: (p: string) => string },
    ];
    expect(opts[2].reasonLabel('other')).toBe('artistic.reason_other');
    // Passages d'un Kata : nom traduit fourni par l'écran (docs/adr/0092 § 3)
    expect(opts[2].programLabel('run1')).toBe(programLabel((k: string) => k, 'run1'));
    expect(opts[2].programLabel('run1')).not.toBe('run1');
  });

  it('HTML : feuille choisie, même rapport ; logo du poste sur les trois sorties (docs/adr/0128 § 5)', async () => {
    for (const fn of [printArtisticHTML, exportArtisticToPDF, saveArtisticHTML]) fn.mockClear();
    const logo = 'data:image/png;base64,AA';
    localStorage.setItem('bellepoule-logo', logo);
    const data = { competitionTitle: 'C', rows: [] };
    reportData.mockResolvedValue(data);
    renderOn('results');
    fireEvent.change(screen.getByLabelText('artistic.sheet_kind'), { target: { value: 'detail' } });
    for (const label of ['artistic.sheet_print', 'artistic.sheet_pdf', 'HTML'])
      fireEvent.click(screen.getByText(label));
    await waitFor(() => expect(saveArtisticHTML).toHaveBeenCalledTimes(1));
    localStorage.removeItem('bellepoule-logo');
    for (const fn of [printArtisticHTML, exportArtisticToPDF, saveArtisticHTML])
      expect(fn).toHaveBeenCalledWith('detail', data, expect.objectContaining({ logo }));
    // L'ordre de passage garde sa portée, en HTML aussi
    fireEvent.change(screen.getByLabelText('artistic.sheet_kind'), { target: { value: 'order' } });
    fireEvent.click(screen.getByText('HTML'));
    await waitFor(() => expect(saveArtisticHTML).toHaveBeenCalledTimes(2));
    expect(reportData).toHaveBeenLastCalledWith('order');
    expect(saveArtisticHTML).toHaveBeenLastCalledWith(
      'order',
      data,
      expect.objectContaining({ logo: null })
    );
  });

  it('ordre de passage : portée « order » quel que soit le choix, état traduit (docs/adr/0128 § 6)', async () => {
    printArtisticHTML.mockClear();
    const data = { competitionTitle: 'C', rows: [] };
    reportData.mockResolvedValue(data);
    renderOn('results');
    fireEvent.change(screen.getByLabelText('artistic.sheet_kind'), { target: { value: 'order' } });
    for (const [n, scope] of ['validated', 'published'].entries()) {
      fireEvent.change(screen.getByLabelText('artistic.export_scope'), {
        target: { value: scope },
      });
      fireEvent.click(screen.getByText('artistic.sheet_print'));
      await waitFor(() => expect(printArtisticHTML).toHaveBeenCalledTimes(n + 1));
      expect(reportData).toHaveBeenLastCalledWith('order');
    }
    expect(printArtisticHTML).toHaveBeenLastCalledWith('order', data, expect.any(Object));
    const opts = (printArtisticHTML.mock.calls[1] as unknown as [string, unknown, any])[2];
    expect(opts.statusLabel('planned')).toBe('artistic.status_planned');
    // Titre de chaque liste, classique compris
    expect(opts.programLabel('free')).toBe('artistic.program_free');
    // La feuille suivante reprend la portée choisie
    fireEvent.change(screen.getByLabelText('artistic.sheet_kind'), { target: { value: 'detail' } });
    fireEvent.click(screen.getByText('artistic.sheet_print'));
    await waitFor(() => expect(reportData).toHaveBeenLastCalledWith('published'));
  });

  it('ordre de passage : chaque état et chaque programme a son libellé dans les dix langues', () => {
    const dir = path.join(__dirname, '../../locales');
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
    expect(files).toHaveLength(10);
    for (const f of files) {
      const { artistic } = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      for (const x of ['technique', 'free', 'run1', 'run2'])
        expect(artistic[`program_${x}`], `${f} ${x}`).toBeTruthy();
      for (const s of PERFORMANCE_STATUSES)
        expect(artistic[`status_${s}`], `${f} ${s}`).toBeTruthy();
    }
  });

  it('bulletin : un juge choisi, noms du règlement fournis (docs/adr/0127 § 14)', async () => {
    printArtisticHTML.mockClear();
    exportArtisticToPDF.mockClear();
    const data = { competitionTitle: 'C', rows: [] };
    reportData.mockResolvedValue(data);
    // J9, remplacé depuis, garde son bulletin
    useArtisticState.mockReturnValue({
      ...stateOf({
        performances: [
          perf({ ballots: [{ judgeId: 'J9', program: 'single', ballotVersion: 1, closed: true }] }),
        ],
      }),
    });
    renderOn('results');
    fireEvent.click(screen.getByText('artistic.sheet_print'));
    await waitFor(() => expect(printArtisticHTML).toHaveBeenCalledTimes(1));
    // Les autres feuilles ne demandent ni ne portent de juge
    expect(screen.queryByLabelText('artistic.judge')).not.toBeInTheDocument();
    const optsOf = (fn: typeof printArtisticHTML, n: number) =>
      (fn.mock.calls[n] as unknown as [string, unknown, Record<string, any>])[2];
    expect(optsOf(printArtisticHTML, 0)).not.toHaveProperty('judgeId');

    fireEvent.change(screen.getByLabelText('artistic.sheet_kind'), { target: { value: 'ballot' } });
    fireEvent.click(screen.getByText('artistic.sheet_print'));
    await waitFor(() => expect(printArtisticHTML).toHaveBeenCalledTimes(2));
    expect(printArtisticHTML).toHaveBeenLastCalledWith('ballot', data, expect.any(Object));
    expect(optsOf(printArtisticHTML, 1).judgeId).toBe('J1');

    expect(
      [...(screen.getByLabelText('artistic.judge') as HTMLSelectElement).options].map(o => o.value)
    ).toEqual(['J1', 'J2', 'J9']);
    fireEvent.change(screen.getByLabelText('artistic.judge'), { target: { value: 'J2' } });
    fireEvent.click(screen.getByText('artistic.sheet_pdf'));
    await waitFor(() => expect(exportArtisticToPDF).toHaveBeenCalledTimes(1));
    const opts = optsOf(exportArtisticToPDF, 0);
    expect(opts.judgeId).toBe('J2');
    expect(opts.ballotLabels.criterion('story')).toBe('artistic.criterion_story');
  });

  it('fiche : une prestation de la portée choisie, toutes par défaut (docs/adr/0128 § 7)', async () => {
    printArtisticHTML.mockClear();
    const data = { competitionTitle: 'C', rows: [] };
    reportData.mockResolvedValue(data);
    useArtisticState.mockReturnValue(
      stateOf({
        performances: [
          perf({ performanceId: 'p1', title: 'Validée', status: 'validated' }),
          perf({ performanceId: 'p2', title: 'Publiée', order: 2, status: 'published' }),
          perf({ performanceId: 'p3', title: 'Prévue', order: 3 }),
        ],
      })
    );
    renderOn('results');
    // Le choix n'existe que pour les notes détaillées
    expect(screen.queryByLabelText('artistic.performances')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('artistic.sheet_kind'), { target: { value: 'detail' } });
    const select = () => screen.getByLabelText('artistic.performances') as HTMLSelectElement;
    const options = () => [...select().options].map(o => o.textContent);
    expect(options()).toEqual(['artistic.all_performances', '1. Validée', '2. Publiée']);
    const print = async (n: number) => {
      fireEvent.click(screen.getByText('artistic.sheet_print'));
      await waitFor(() => expect(printArtisticHTML).toHaveBeenCalledTimes(n));
      const [kind, , opts] = printArtisticHTML.mock.calls[n - 1] as unknown as [string, any, any];
      expect(kind).toBe('detail');
      return opts.performanceId;
    };
    expect(await print(1)).toBe('');
    fireEvent.change(select(), { target: { value: 'p1' } });
    expect(await print(2)).toBe('p1');
    expect(reportData).toHaveBeenLastCalledWith('validated');
    // Hors de la nouvelle portée : retour à toutes, affiché
    fireEvent.change(screen.getByLabelText('artistic.export_scope'), {
      target: { value: 'published' },
    });
    expect(options()).toEqual(['artistic.all_performances', '2. Publiée']);
    expect(select().value).toBe('');
    expect(await print(3)).toBe('');
    expect(reportData).toHaveBeenLastCalledWith('published');
  });

  it('dossier complet : ordre en portée « order », le reste dans la portée choisie (docs/adr/0128 §§ 6 et 7)', async () => {
    outputArtisticBook.mockClear();
    reportData.mockImplementation(async (scope: string) => ({ scope }));
    renderOn('results');
    fireEvent.change(screen.getByLabelText('artistic.sheet_kind'), { target: { value: 'book' } });
    fireEvent.change(screen.getByLabelText('artistic.export_scope'), {
      target: { value: 'published' },
    });
    for (const [n, [label, action]] of [
      ['artistic.sheet_print', 'print'],
      ['artistic.sheet_pdf', 'pdf'],
      ['HTML', 'html'],
    ].entries()) {
      fireEvent.click(screen.getByText(label));
      await waitFor(() => expect(outputArtisticBook).toHaveBeenCalledTimes(n + 1));
      expect(outputArtisticBook).toHaveBeenLastCalledWith(
        action,
        { scope: 'order' },
        { scope: 'published' },
        expect.any(Function)
      );
    }
    // Chaque feuille garde ses libellés : programmes nommés sur l'ordre de passage
    const optsOf = outputArtisticBook.mock.calls[0][3] as (k: string) => any;
    expect(optsOf('order').programLabel('free')).toBe('artistic.program_free');
    expect(optsOf('detail').programLabel('free')).toBe('free');
    expect(optsOf('detail')).not.toHaveProperty('performanceId');

    // Un des deux rapports refusé : rien ne sort
    for (const refused of ['order', 'published']) {
      reportData.mockClear();
      reportData.mockImplementation(async (s: string) => (s === refused ? null : { scope: s }));
      fireEvent.click(screen.getByText('artistic.sheet_print'));
      await waitFor(() => expect(reportData).toHaveBeenCalledWith(refused));
      await act(async () => undefined);
    }
    expect(outputArtisticBook).toHaveBeenCalledTimes(3);
  });

  it('feuille papier : par prestation non sortie, ou sans prestation ; règlement seul, portée sans effet (docs/adr/0128 § 8)', async () => {
    const outputs = [
      ['artistic.sheet_print', printArtisticHTML],
      ['artistic.sheet_pdf', exportArtisticToPDF],
      ['HTML', saveArtisticHTML],
    ] as const;
    for (const [, output] of outputs) output.mockClear();
    run.mockClear();
    const data = { competitionTitle: 'C', rows: [] };
    reportData.mockResolvedValue(data);
    useArtisticState.mockReturnValue(
      stateOf({
        performances: [
          perf({ performanceId: 'p1', title: 'Prévue' }),
          perf({ performanceId: 'p2', title: 'Validée', order: 2, status: 'validated' }),
          perf({ performanceId: 'p3', title: 'Sortie', order: 3, status: 'withdrawn' }),
        ],
      })
    );
    renderOn('results');
    fireEvent.change(screen.getByLabelText('artistic.sheet_kind'), { target: { value: 'blank' } });
    fireEvent.change(screen.getByLabelText('artistic.export_scope'), {
      target: { value: 'published' },
    });
    const select = screen.getByLabelText('artistic.performances') as HTMLSelectElement;
    expect([...select.options].map(o => o.textContent)).toEqual([
      'artistic.all_performances',
      '1. Prévue',
      '2. Validée',
      'artistic.no_performance',
    ]);
    for (const [label, output] of outputs) {
      fireEvent.click(screen.getByText(label));
      await waitFor(() => expect(output).toHaveBeenCalledTimes(1));
      const [kind, sent, opts] = output.mock.calls[0] as unknown as [string, unknown, any];
      expect([kind, sent]).toEqual(['blank', data]);
      // Rapport sans note : portée « order », jamais celle des résultats
      expect(reportData).toHaveBeenLastCalledWith('order');
      expect(opts.performanceId).toBe('');
      expect(opts.blank.withoutPerformance).toBe(false);
      expect(opts.blank.programs).toMatchObject([{ program: 'single', phrases: { max: 10 } }]);
      expect(opts.blank.programs[0].criteria[0]).toEqual({ id: 'story', max: 10 });
      expect(opts.ballotLabels.criterion('story')).toBe('artistic.criterion_story');
      expect(opts.programLabel('free')).toBe('artistic.program_free');
      expect(opts).not.toHaveProperty('judgeId');
    }
    const printed = async (value: string, n: number) => {
      fireEvent.change(select, { target: { value } });
      fireEvent.click(screen.getByText('artistic.sheet_print'));
      await waitFor(() => expect(printArtisticHTML).toHaveBeenCalledTimes(n));
      return (printArtisticHTML.mock.calls[n - 1] as unknown as [string, unknown, any])[2];
    };
    expect(await printed('p2', 2)).toMatchObject({
      performanceId: 'p2',
      blank: { withoutPerformance: false },
    });
    expect((await printed(select.options[3].value, 3)).blank.withoutPerformance).toBe(true);
    // Saisie par la feuille de juge du poste seulement : éditer n'écrit rien
    expect(run).not.toHaveBeenCalled();
  });

  it('feuille papier sans aucune prestation : « sans prestation » seul choix', () => {
    useArtisticState.mockReturnValue(stateOf({ performances: [], ranking: [] }));
    renderOn('results');
    fireEvent.change(screen.getByLabelText('artistic.sheet_kind'), { target: { value: 'blank' } });
    const select = screen.getByLabelText('artistic.performances') as HTMLSelectElement;
    expect([...select.options].map(o => o.textContent)).toEqual(['artistic.no_performance']);
    expect(select.selectedIndex).toBe(0);
  });

  it('refus du contrat : rien n’est imprimé', async () => {
    printArtisticHTML.mockClear();
    reportData.mockResolvedValue(null);
    renderOn('results');
    fireEvent.click(screen.getByText('artistic.sheet_print'));
    await waitFor(() => expect(reportData).toHaveBeenCalled());
    expect(printArtisticHTML).not.toHaveBeenCalled();
  });
});

describe('ArtisticView', () => {
  it('affiche profil, prestation, note et classement du moteur', () => {
    render(<ArtisticView competition={competition} />);
    expect(screen.getByText('Laser 2026-2027', { exact: false })).toBeInTheDocument();
    expect(screen.getByText(/artistic.provisional/)).toBeInTheDocument();
    for (const tab of ['conduct', 'results']) {
      goTab(tab);
      expect(screen.getAllByText('Duel des sabres').length).toBeGreaterThan(0);
      expect(screen.getAllByText('25.00').length).toBeGreaterThan(0);
    }
  });

  it('avance l’état par la commande du contrat', () => {
    renderOn('conduct');
    fireEvent.click(screen.getByText('artistic.status_called'));
    expect(run).toHaveBeenCalledWith('changeArtisticPerformanceStatus', {
      competitionId: 'c1',
      performanceId: 'p1',
      status: 'called',
    });
  });

  it('deux programmes : appelle un passage, pas la prestation ; suit le passage en cours (ADR-0127 § 6)', () => {
    const passages = (free: string, nextStatus: string | null) => [
      { program: 'technique', order: 1, rank: 0, status: 'finished', nextStatus: null },
      { program: 'free', order: 1, rank: 0, status: free, nextStatus },
    ];
    const show = (over: object) => {
      const s = stateOf({ performances: [perf(over)] });
      s.profiles[0].programs = ['technique', 'free'];
      useArtisticState.mockReturnValue(s);
    };
    show({ passages: passages('planned', 'called') });
    const { rerender } = renderOn('conduct');
    expect(screen.queryByText('artistic.status_called')).toBeNull();
    fireEvent.click(screen.getByText('artistic.program_free : artistic.status_called'));
    expect(run).toHaveBeenCalledWith('changeArtisticPassageStatus', {
      competitionId: 'c1',
      performanceId: 'p1',
      program: 'free',
      status: 'called',
    });
    show({
      status: 'running',
      nextStatus: null,
      byPassage: true,
      passages: passages('called', 'running'),
    });
    rerender(<ArtisticView competition={competition} />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'artistic.program_free — artistic.status_called'
    );
    fireEvent.click(screen.getByText('artistic.select_current'));
    expect(screen.getByLabelText('artistic.program')).toHaveValue('free');
  });

  it('passage en cours : interrompu puis repris, rien à interrompre sinon (ADR-0127 § 6)', () => {
    const interrupt = 'artistic.program_free : artistic.passage_interrupt';
    const show = (free: string, nextStatus: string | null) => {
      const s = stateOf({
        performances: [
          perf({
            status: 'running',
            nextStatus: null,
            byPassage: true,
            passages: [
              { program: 'technique', order: 1, rank: 0, status: 'finished', nextStatus: null },
              { program: 'free', order: 1, rank: 0, status: free, nextStatus },
            ],
          }),
        ],
      });
      s.profiles[0].programs = ['technique', 'free'];
      useArtisticState.mockReturnValue(s);
    };
    show('running', 'finished');
    const { rerender } = renderOn('conduct');
    expect(
      screen.queryByText('artistic.program_technique : artistic.passage_interrupt')
    ).toBeNull();
    fireEvent.click(screen.getByText(interrupt));
    expect(run).toHaveBeenLastCalledWith('changeArtisticPassageStatus', {
      competitionId: 'c1',
      performanceId: 'p1',
      program: 'free',
      status: 'interrupted',
    });
    show('interrupted', 'running');
    rerender(<ArtisticView competition={competition} />);
    expect(screen.queryByText(interrupt)).toBeNull();
    fireEvent.click(screen.getByText('artistic.program_free : artistic.status_running'));
    expect(run).toHaveBeenLastCalledWith(
      'changeArtisticPassageStatus',
      expect.objectContaining({ program: 'free', status: 'running' })
    );
    show('called', 'running');
    rerender(<ArtisticView competition={competition} />);
    expect(screen.queryByText(interrupt)).toBeNull();
  });

  it('feuille de juge : affichée une fois la prestation et le juge choisis, notes par clic', async () => {
    renderOn('conduct');
    expect(screen.queryByText('artistic.sheet_next')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'artistic.performances' }), {
      target: { value: 'p1' },
    });
    fireEvent.change(screen.getByLabelText('artistic.judge'), { target: { value: 'J1' } });
    expect(screen.getByText('artistic.sheet_next')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '8' }));
    await waitFor(() => expect(run).toHaveBeenCalled());
    const [name, input] = run.mock.calls[0] as unknown as [string, any];
    expect(name).toBe('submitArtisticBallot');
    expect(input.program).toBe('single');
    expect(input.phrases).toEqual([{ phraseId: 'p1', difficulty: 'simple', mark: 8 }]);
    expect(Object.values(input.criteria).every(v => v === null)).toBe(true);
  });

  it('clic sur le titre d’une prestation : la sélectionne pour la saisie du bulletin', () => {
    renderOn('conduct');
    const pick = screen.getByRole('button', { name: 'Duel des sabres' });
    expect(pick).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(pick);
    expect(pick).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('combobox', { name: 'artistic.performances' })).toHaveValue('p1');
  });

  it('import .chore : contenu du fichier envoyé à la commande du contrat, annulation sans effet', async () => {
    openDataFiles.mockResolvedValueOnce(null);
    renderOn('participants');
    fireEvent.click(screen.getByText('artistic.import_chore'));
    await waitFor(() => expect(openDataFiles).toHaveBeenCalledTimes(1));
    expect(run).not.toHaveBeenCalled();
    openDataFiles.mockResolvedValueOnce([{ name: 'a.chore', content: 'PFhtbC8+' }]);
    run.mockResolvedValueOnce({
      title: 'A',
      matchedFighters: 1,
      unmatchedFighters: 0,
      warnings: [],
    } as never);
    fireEvent.click(screen.getByText('artistic.import_chore'));
    await waitFor(() => expect(run).toHaveBeenCalled());
    expect(run).toHaveBeenCalledWith('importArtisticChoreography', {
      competitionId: 'c1',
      content: 'PFhtbC8+',
    });
  });

  it('.chore rattaché (ADR-0127 § 4) : un seul fichier, pour la prestation de la ligne ; annulation sans effet', async () => {
    const { result } = renderHook(() => useChoreImport('c1', run as never));
    openDataFile.mockResolvedValueOnce(null);
    await act(() => result.current.importFiles('p1'));
    expect(run).not.toHaveBeenCalled();
    run.mockResolvedValueOnce({
      title: 'A',
      matchedFighters: 1,
      unmatchedFighters: 0,
      warnings: [],
    } as never);
    openDataFile.mockResolvedValueOnce({ name: 'a.chore', content: 'PFhtbC8+' });
    await act(() => result.current.importFiles('p1'));
    expect(run.mock.calls).toEqual([
      [
        'importArtisticChoreography',
        { competitionId: 'c1', content: 'PFhtbC8+', performanceId: 'p1' },
      ],
    ]);
  });

  it('import de plusieurs .chore : une commande par fichier, dans l’ordre ; un refus n’arrête pas la suite', async () => {
    openDataFiles.mockResolvedValueOnce(
      ['a', 'b', 'c'].map(n => ({ name: `${n}.chore`, content: n }))
    );
    const ok = { title: 'A', matchedFighters: 1, unmatchedFighters: 0, warnings: [] };
    run.mockResolvedValueOnce(ok as never);
    run.mockResolvedValueOnce(null as never);
    run.mockResolvedValueOnce({ ...ok, warnings: ['kata_not_scored'] } as never);
    renderOn('participants');
    fireEvent.click(screen.getByText('artistic.import_chore'));
    expect(await screen.findByText(/^c\.chore/)).toHaveTextContent(
      'c.chore : artistic.chore_imported artistic.chore_warning_kata_not_scored'
    );
    expect(screen.getByText(/^a\.chore/)).toHaveTextContent('artistic.chore_imported');
    expect(screen.getByText('artistic.chore_refused')).toBeInTheDocument();
    expect(run.mock.calls.map(c => (c as unknown as [string, any])[1].content)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('formes déclarées d’un Kata affichées avec la prestation', () => {
    const cells = [
      { form: 'F2' as const, connected: true },
      { form: 'F1' as const, connected: false },
      { form: null, connected: false },
    ];
    expect(formsText(cells)).toBe('F2 + F1 · ?');
    const declared = { durationMs: null, oppositionMs: null, phrases: 3, fighters: 1, cells };
    useArtisticState.mockReturnValue({
      ...useArtisticState(),
      ...stateOf({ performances: [perf({ declared })] }),
    });
    renderOn('participants');
    expect(screen.getByText('artistic.declared_forms')).toBeInTheDocument();
  });

  it('jury composé J1..Jn par la commande', () => {
    useArtisticState.mockReturnValue(stateOf({ jury: null }));
    renderOn('pairing');
    fireEvent.click(screen.getByText('artistic.compose_jury'));
    expect(run).toHaveBeenCalledWith('composeArtisticJury', {
      competitionId: 'c1',
      judgeIds: ['J1', 'J2', 'J3', 'J4', 'J5'],
      presidentId: 'J1',
    });
  });
});

describe('ArtisticView : pénalité', () => {
  it('décision envoyée par decideArtisticPenalty', async () => {
    renderOn('conduct');
    fireEvent.change(screen.getByRole('combobox', { name: 'artistic.performances' }), {
      target: { value: 'p1' },
    });
    fireEvent.change(screen.getByLabelText('artistic.penalty_points'), { target: { value: '2' } });
    fireEvent.click(screen.getByText('artistic.decide_penalty'));
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith('decideArtisticPenalty', {
        competitionId: 'c1',
        performanceId: 'p1',
        points: 2,
      })
    );
  });
});

describe('ArtisticView : onglets (ADR-0127 § 1)', () => {
  const ORDER = [
    'competition',
    'participants',
    'order',
    'pairing',
    'conduct',
    'results',
    'journal',
  ];

  it('sept onglets dans l’ordre, aucune étape sportive', () => {
    const { container } = render(<ArtisticView competition={competition} />);
    expect(Array.from(container.querySelectorAll('.phase-step-label'), e => e.textContent)).toEqual(
      ORDER.map(tab => `artistic.tab_${tab}`)
    );
    expect(tabStep('competition')).toHaveAttribute('aria-current', 'step');
  });

  it('sans prestation : ordres et conduite fermés, la raison est dite', () => {
    useArtisticState.mockReturnValue(stateOf({ performances: [], ranking: [] }));
    render(<ArtisticView competition={competition} />);
    for (const tab of ['order', 'conduct']) {
      expect(tabStep(tab)).toHaveAttribute('aria-disabled', 'true');
      expect(tabStep(tab)).toHaveAccessibleDescription('artistic.tab_needs_performance');
      goTab(tab);
      expect(tabStep('competition')).toHaveAttribute('aria-current', 'step');
    }
    expect(screen.getByRole('status')).toHaveTextContent('artistic.tab_needs_performance');
    for (const tab of ['participants', 'pairing', 'results', 'journal']) {
      expect(tabStep(tab)).not.toHaveAttribute('aria-disabled');
    }
  });

  it('exports et impressions : dans Résultats seulement', () => {
    render(<ArtisticView competition={competition} />);
    for (const tab of ORDER) {
      goTab(tab);
      expect(screen.queryByText('artistic.export_csv') !== null).toBe(tab === 'results');
      expect(screen.queryByText('artistic.sheet_print') !== null).toBe(tab === 'results');
    }
  });

  it('ordre de passage : prestations par numéro, sans action', () => {
    renderOn('order');
    expect(screen.getByRole('cell', { name: 'Duel des sabres' })).toBeInTheDocument();
    expect(screen.queryByText('artistic.status_called')).toBeNull();
  });

  it('Résultats : « Corriger » ouvre la prestation dans Conduite', () => {
    renderOn('results');
    fireEvent.click(screen.getByRole('button', { name: 'artistic.correct Duel des sabres' }));
    expect(tabStep('conduct')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('combobox', { name: 'artistic.performances' })).toHaveValue('p1');
  });

  const deliberation = (over: object = {}) => ({
    open: true,
    canReopen: false,
    viewerRestricted: false,
    juryCount: 2,
    threshold: 2,
    reasons: [{ code: 'involuntary_contact', color: 'yellow', points: 0.5 }],
    judges: [],
    incidents: [],
    counters: { reported: 0, validatedPoints: 0, eliminated: false, final: 25 },
    ...over,
  });

  it('conduite : prestation sur la piste, bulletins reçus et clos', () => {
    const ballot = (judgeId: string, closed: boolean) => ({
      program: 'single',
      judgeId,
      ballotVersion: 1,
      closed,
    });
    const ballots = [ballot('J1', true), ballot('J2', true), ballot('J3', false)];
    useArtisticState.mockReturnValue(
      stateOf({ performances: [perf({ status: 'running', ballots })] })
    );
    renderOn('conduct');
    expect(screen.getByText('artistic.current_performance', { exact: false })).toHaveTextContent(
      'Duel des sabres'
    );
    expect(screen.getByText('artistic.ballots_closed:2').closest('td')).toHaveTextContent(
      /^3\s*artistic\.ballots_closed:2$/
    );
    fireEvent.click(screen.getByText('artistic.select_current'));
    expect(screen.getByRole('combobox', { name: 'artistic.performances' })).toHaveValue('p1');
  });

  it('conduite : chronométrage et délibération de la prestation choisie', () => {
    const value = stateOf({ performances: [perf({ category: 'duel' })] });
    value.profiles = [{ ...value.profiles[0], discipline: 'laser_choreography' } as never];
    useArtisticState.mockReturnValue(value);
    useArtisticTiming.mockReturnValue({
      timing: {
        limits: { minMs: 120000, maxMs: 240000, oppositionRatio: 0.6 },
        timekeepers: [],
        divergence: null,
        provisional: false,
      },
      clockOffset: 0,
    });
    useArtisticDeliberation.mockReturnValue(deliberation());
    renderOn('conduct');
    fireEvent.click(screen.getByRole('button', { name: 'Duel des sabres' }));
    expect(screen.getByRole('heading', { name: 'artistic.timing' })).toBeInTheDocument();
    expect(screen.getByTestId('timing-clock')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'artistic.deliberation' })).toBeInTheDocument();
    expect(screen.getByTestId('final-score')).toHaveTextContent('25.00');
  });

  it('Résultats : « Corriger » mène à la réouverture proposée dans Conduite', () => {
    useArtisticState.mockReturnValue(stateOf({ performances: [perf({ status: 'validated' })] }));
    useArtisticDeliberation.mockReturnValue(deliberation({ open: false, canReopen: true }));
    renderOn('results');
    expect(screen.queryByText('artistic.reopen')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'artistic.correct Duel des sabres' }));
    fireEvent.click(screen.getByText('artistic.reopen'));
    expect(run).toHaveBeenCalledWith(
      'reopenArtisticPerformance',
      expect.objectContaining({ competitionId: 'c1', performanceId: 'p1' })
    );
  });

  it('Résultats : prestation validée sans rang, « Corriger » présent', () => {
    const base = stateOf({ performances: [perf({ status: 'validated' })] });
    useArtisticState.mockReturnValue({ ...base, state: { ...base.state, ranking: [] } });
    renderOn('results');
    fireEvent.click(screen.getByRole('button', { name: 'artistic.correct Duel des sabres' }));
    expect(tabStep('conduct')).toHaveAttribute('aria-current', 'step');
  });

  it('règlement et « provisoire » visibles sur tous les onglets', () => {
    const { container } = render(<ArtisticView competition={competition} />);
    for (const tab of ORDER) {
      goTab(tab);
      expect(container.querySelector('.artistic-header-sub')).toHaveTextContent('Laser 2026-2027');
      expect(screen.getByText('artistic.provisional')).toBeVisible();
    }
  });

  it('onglets publiés au registre des phases ; le choisir change l’onglet', () => {
    render(<ArtisticView competition={competition} />);
    expect(getPhaseTargets().map(target => target.id)).toEqual(ORDER.slice(1));
    act(() => selectPhase('results'));
    expect(tabStep('results')).toHaveAttribute('aria-current', 'step');
    expect(getPhaseTargets().map(target => target.id)).not.toContain('results');
  });

  it('journal : événements artistiques seulement, noms résolus, aucune note', async () => {
    const at = '2027-01-01T10:00:00.000Z';
    journal.events = [
      { eventId: 'e1', revision: 1, at, author: null, type: 'FencerCheckedIn', payload: {} },
      {
        eventId: 'e2',
        revision: 2,
        at,
        author: 'dt',
        type: 'ArtisticBallotSubmitted',
        payload: { performanceId: 'p1', judgeId: 'J1', phrases: [{ mark: 7.25 }] },
      },
    ];
    const { container } = renderOn('journal');
    expect(await screen.findByText('artistic.event_ArtisticBallotSubmitted')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Duel des sabres' })).toBeInTheDocument();
    expect(screen.queryByText('artistic.event_FencerCheckedIn')).toBeNull();
    expect(container).not.toHaveTextContent('7.25');
    expect(run).not.toHaveBeenCalled();
  });

  it('journal : auteur rendu par son nom de connexion, sans session ; login du juge', async () => {
    const at = '2027-01-01T10:00:00.000Z';
    const event = (revision: number, author: string) => ({
      eventId: `a${revision}`,
      revision,
      at,
      author,
      type: 'ArtisticBallotClosed',
      payload: { performanceId: 'p1', judgeId: 'J2' },
    });
    journal.events = [
      event(1, 'acc-dt@sess-111'),
      event(2, 'acc-parti@sess-222'),
      event(3, 'jury:J2'),
    ];
    useArtisticState.mockReturnValue({
      ...stateOf({
        jury: {
          judgeIds: ['J1', 'J2'],
          presidentId: 'J1',
          accounts: [{ judgeId: 'J2', accountId: 'acc-j2' }],
        },
      }),
      accounts: [
        { accountId: 'acc-dt', login: 'direction' },
        { accountId: 'acc-j2', login: 'juge2' },
      ],
    });
    const { container } = renderOn('journal');
    expect(await screen.findByRole('cell', { name: 'direction' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'artistic.journal_unknown_account' })).toBeVisible();
    // Juge : détail des trois événements, et auteur de celui saisi par code
    expect(screen.getAllByRole('cell', { name: 'J2 (juge2)' })).toHaveLength(4);
    expect(container).not.toHaveTextContent(/sess-|acc-/);
  });

  it('« Corriger » : absent d’une prestation publiée ou sortie', () => {
    for (const status of ['published', 'withdrawn', 'excluded', 'cancelled']) {
      useArtisticState.mockReturnValue(stateOf({ performances: [perf({ status })] }));
      const view = renderOn('results');
      expect(screen.queryByText('artistic.correct')).toBeNull();
      view.unmount();
    }
  });

  it('Résultats : départage proposé entre ex aequo, envoyé au contrat', () => {
    useArtisticState.mockReturnValue(
      stateOf({
        performances: [
          perf({ status: 'validated' }),
          perf({ performanceId: 'p2', title: 'Ombre', order: 2, status: 'validated' }),
        ],
        ranking: ['p1', 'p2'].map(id => ({ id, rank: 1, final: 25, juryRequired: true })),
      })
    );
    renderOn('results');
    fireEvent.click(screen.getByRole('button', { name: 'artistic.tie_up Ombre' }));
    fireEvent.click(screen.getByRole('button', { name: 'artistic.tie_save' }));
    expect(run).toHaveBeenCalledWith('decideArtisticTie', {
      competitionId: 'c1',
      performanceIds: ['p2', 'p1'],
      authorityId: 'dt',
    });
  });

  it('journal : un départage nomme ses prestations dans l’ordre du jury', async () => {
    useArtisticState.mockReturnValue(
      stateOf({ performances: [perf(), perf({ performanceId: 'p2', title: 'Ombre', order: 2 })] })
    );
    journal.events = [
      {
        eventId: 'e1',
        revision: 1,
        type: ARTISTIC_EVENT.tieDecided,
        at: '2027-01-01T10:00:00.000Z',
        author: null,
        payload: { performanceIds: ['p2', 'p1'], authorityId: 'dt' },
      },
    ];
    renderOn('journal');
    expect(await screen.findByText('Ombre › Duel des sabres')).toBeInTheDocument();
  });

  it('chaque événement artistique a un libellé', () => {
    for (const type of Object.values(ARTISTIC_EVENT)) {
      expect(Object.keys((fr as any).artistic)).toContain(`event_${type}`);
    }
  });
});

describe('ArtisticGate', () => {
  it('lecture en cours : squelette ; sportive : écran sportif ; artistique : écran artistique', async () => {
    useIsArtistic.mockReturnValue(null);
    const { rerender } = render(
      <ArtisticGate competition={competition}>
        <div>sport</div>
      </ArtisticGate>
    );
    expect(screen.getByText('skeleton')).toBeInTheDocument();
    useIsArtistic.mockReturnValue(false);
    rerender(
      <ArtisticGate competition={competition}>
        <div>sport</div>
      </ArtisticGate>
    );
    expect(screen.getByText('sport')).toBeInTheDocument();
    useIsArtistic.mockReturnValue(true);
    rerender(
      <ArtisticGate competition={competition}>
        <div>sport</div>
      </ArtisticGate>
    );
    await waitFor(() => expect(screen.getByText(/Laser 2026-2027/)).toBeInTheDocument());
    expect(screen.queryByText('sport')).toBeNull();
  });
});

describe('traductions', () => {
  it('toutes les clés utilisées par l’écran existent en français', () => {
    const keys = Object.keys((fr as any).artistic);
    for (const k of [
      'format',
      'jury',
      'performances',
      'ballot',
      'ranking',
      'status_planned',
      'status_published',
      'program_free',
      'criterion_story',
      'criterion_physical',
      'difficulty_advanced',
    ]) {
      expect(keys).toContain(k);
    }
  });
});

describe('saisie distante (#2315)', () => {
  it('l’écran artistique porte le bouton « Saisie distante »', () => {
    useArtisticState.mockReturnValue(stateOf());
    renderOn('pairing');
    expect(
      screen.getByRole('button', { name: 'competitionHeader.remote_button' })
    ).toBeInTheDocument();
  });
});

describe('règlement personnalisé (docs/adr/0125)', () => {
  it('nom et révision figés avec l’épreuve, sans la bibliothèque, jamais « Officiel »', () => {
    const value = stateOf();
    const definition = { ...value.profiles[0], id: 'club', label: 'Open du club', revision: 3 };
    useArtisticState.mockReturnValue({
      ...value,
      state: { ...value.state, profile: { profileId: 'club', definition } },
    });
    const { container } = render(<ArtisticView competition={competition} />);
    const header = container.querySelector('.artistic-header-sub');
    expect(header).toHaveTextContent(/^Open du club — /);
    expect(header).toHaveTextContent(/3|rulesProfiles\.revision/);
    expect(container).not.toHaveTextContent(/officiel|official/i);
  });
});

describe('ArtisticView : président qui ne note pas (ADR-0127 § 2)', () => {
  it('signalé à part, et recomposer le garde hors des juges', () => {
    useArtisticState.mockReturnValue(
      stateOf({ jury: { judgeIds: ['J1', 'J2'], presidentId: 'P' } })
    );
    renderOn('pairing');
    expect(screen.getByText('artistic.president_silent')).toBeInTheDocument();
    expect(screen.getByLabelText('artistic.president_scores')).not.toBeChecked();
    fireEvent.click(screen.getByText('artistic.compose_jury'));
    expect(run).toHaveBeenCalledWith(
      'composeArtisticJury',
      expect.objectContaining({ presidentId: 'P' })
    );
  });
});

describe('ArtisticView : nombre de juges (ADR-0127 § 2)', () => {
  const count = () => screen.getByLabelText('artistic.judge_count');

  it('montre la taille du jury en place ; une saisie reste jusqu’au changement de jury', () => {
    const jury = { judgeIds: ['J1', 'J2', 'J3'], presidentId: 'J1' };
    useArtisticState.mockReturnValue(stateOf({ jury }));
    const { rerender } = renderOn('pairing');
    expect(count()).toHaveValue(3);
    fireEvent.change(count(), { target: { value: '7' } });
    useArtisticState.mockReturnValue(stateOf({ jury: { ...jury } }));
    rerender(<ArtisticView competition={competition} />);
    expect(count()).toHaveValue(7);
  });

  it('sans jury : cinq', () => {
    useArtisticState.mockReturnValue(stateOf({ jury: null }));
    renderOn('pairing');
    expect(count()).toHaveValue(5);
  });
});

describe('ArtisticView : jury nommé et présence (ADR-0127 § 8)', () => {
  const previous = journal.client.query.getMockImplementation()!;
  let connectedJudgeIds: string[] = [];
  beforeEach(() => {
    connectedJudgeIds = [];
    journal.client.query.mockImplementation(async (name: string) => {
      if (name === 'listReferees')
        return [
          { id: 'r1', lastName: 'Durand', firstName: 'Ana' },
          { id: 'r2', lastName: 'Petit', firstName: 'Noé' },
        ];
      if (name === 'getArtisticJuryAccessStatus') return { connectedJudgeIds };
      return previous(name);
    });
  });
  afterEach(() => {
    journal.client.query.mockImplementation(previous);
    vi.useRealTimers();
  });
  const jury = (referees: object[], presidentId = 'J1') => ({
    jury: { judgeIds: ['J1', 'J2'], presidentId, accounts: [], referees },
  });

  it('bulletin : le juge par son numéro, jamais son nom (ADR-0092 § 3)', async () => {
    printArtisticHTML.mockClear();
    const data = { competitionTitle: 'C', rows: [] };
    reportData.mockResolvedValue(data);
    useArtisticState.mockReturnValue(stateOf(jury([{ judgeId: 'J1', refereeId: 'r1' }])));
    renderOn('results');
    fireEvent.change(screen.getByLabelText('artistic.sheet_kind'), { target: { value: 'ballot' } });
    // Le nom aide à choisir à l'écran, il ne sort pas sur la feuille
    await screen.findByRole('option', { name: /Durand/ });
    fireEvent.click(screen.getByText('artistic.sheet_print'));
    await waitFor(() => expect(printArtisticHTML).toHaveBeenCalledTimes(1));
    const opts = (printArtisticHTML.mock.calls[0] as unknown as unknown[])[2];
    expect(opts).toMatchObject({ judgeId: 'J1' });
    expect(JSON.stringify(opts)).not.toContain('Durand');
  });

  it('un arbitre choisi est transmis par identifiant, pris par un seul juge', async () => {
    renderOn('pairing');
    fireEvent.change(await screen.findByLabelText('referee.arbitre J1'), {
      target: { value: 'r1' },
    });
    const second = screen.getByLabelText('referee.arbitre J2') as HTMLSelectElement;
    expect(Array.from(second.options).find(o => o.value === 'r1')?.disabled).toBe(true);
    fireEvent.click(screen.getByText('artistic.compose_jury'));
    expect(run).toHaveBeenCalledWith('composeArtisticJury', {
      competitionId: 'c1',
      judgeIds: ['J1', 'J2'],
      presidentId: 'J1',
      referees: [{ judgeId: 'J1', refereeId: 'r1' }],
    });
  });

  it('nom résolu par l’écran ; juge sans arbitre : sans nom ; arbitre désinscrit : ni nom ni renvoi', async () => {
    useArtisticState.mockReturnValue(
      stateOf(
        jury([
          { judgeId: 'J1', refereeId: 'r1' },
          { judgeId: 'J2', refereeId: 'parti' },
        ])
      )
    );
    const { container } = renderOn('pairing');
    expect(await screen.findByText(/Durand Ana/, { selector: 'small' })).toBeInTheDocument();
    const second = container.querySelectorAll('.artistic-chips li')[1];
    expect(second).toHaveTextContent(/^J2$/);
    fireEvent.click(screen.getByText('artistic.compose_jury'));
    expect(run).toHaveBeenCalledWith(
      'composeArtisticJury',
      expect.objectContaining({ referees: [{ judgeId: 'J1', refereeId: 'r1' }] })
    );
    goTab('conduct');
    expect(screen.getByRole('option', { name: 'J1 — Durand Ana' })).toHaveValue('J1');
  });

  it('présence : jurés connectés signalés, président silencieux compris, relue sans action', async () => {
    vi.useFakeTimers();
    useArtisticState.mockReturnValue(stateOf(jury([], 'P')));
    const { container } = renderOn('pairing');
    const chips = () =>
      Array.from(container.querySelectorAll('.artistic-chips li')).map(
        li => li.querySelector('.badge') !== null
      );
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(chips()).toEqual([false, false, false]);
    connectedJudgeIds = ['J2', 'P'];
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(chips()).toEqual([true, false, true]);
    expect(run).not.toHaveBeenCalled();
  });
});

describe('ArtisticView : tireurs de l’épreuve (ADR-0127 § 3)', () => {
  it('lus par listFencers, noms affichés à côté du titre', async () => {
    const previous = journal.client.query.getMockImplementation()!;
    journal.client.query.mockImplementation(async (name: string) =>
      name === 'listFencers' ? [{ id: 'a', lastName: 'Martin', firstName: 'Lou' }] : previous(name)
    );
    useArtisticState.mockReturnValue(stateOf({ performances: [perf({ fencerIds: ['a'] })] }));
    renderOn('order');
    expect(await screen.findByText('Martin Lou')).toBeInTheDocument();
    expect(journal.client.query).toHaveBeenCalledWith('listFencers', { competitionId: 'c1' });
    journal.client.query.mockImplementation(previous);
  });
});
