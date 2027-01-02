// @vitest-environment jsdom
/**
 * Onglet Participants (docs/adr/0127 § 3) : opérations existantes et lecteurs d'import existants,
 * aucune règle à l'écran.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
const confirm = vi.fn(async () => true);
vi.mock('../ConfirmDialog', () => ({ useConfirm: () => ({ confirm }) }));
const showToast = vi.fn();
vi.mock('../Toast', () => ({ useToast: () => ({ showToast }) }));
const openImportFile = vi.fn();
vi.mock('../../hooks/useCompetitionImport', () => ({
  openImportFile: (...a: unknown[]) => openImportFile(...a),
}));
vi.mock('../../platform/PlatformContext', () => ({ usePlatform: () => ({}) }));
vi.mock('../../api/BpmClientContext', () => ({ useBpmClient: () => ({}) }));
vi.mock('../ImportModal', () => ({
  default: ({ onImport }: { onImport: (f: object[]) => void }) => (
    <button onClick={() => onImport([{ lastName: 'Durand', firstName: 'Sam' }])}>do-import</button>
  ),
}));

const importFiles = vi.fn();
import ArtisticParticipants from './ArtisticParticipants';

const run = vi.fn(async (..._a: unknown[]) => ({}) as object | null);
const reloadFencers = vi.fn(async () => undefined);

const fencer = (id: string, lastName: string) =>
  ({
    id,
    lastName,
    firstName: 'Lou',
    gender: 'X',
    nationality: 'FRA',
    status: 'N',
    club: null,
    license: null,
    birthDate: null,
  }) as never;

const perf = (over: object = {}) =>
  ({
    performanceId: 'p1',
    title: 'Les Sabres',
    order: 1,
    fencerIds: ['a', 'b'],
    status: 'planned',
    category: null,
    declared: null,
    ...over,
  }) as never;

const LASER = {
  discipline: 'laser_choreography',
  programs: ['single'],
  categories: [{ id: 'duel', minFighters: 2, maxFighters: 2 }],
} as never;
const KATA = { discipline: 'laser_choreography', kata: {}, categories: [] } as never;

const view = (over: { profile?: never; performances?: never[] } = {}) =>
  render(
    <ArtisticParticipants
      competitionId="c1"
      profile={over.profile ?? LASER}
      performances={over.performances ?? []}
      fencers={[fencer('a', 'Martin'), fencer('b', 'Petit')]}
      reloadFencers={reloadFencers}
      run={run as never}
      chore={{ importFiles, busy: false, report: [] }}
    />
  );

const check = (name: string) => fireEvent.click(screen.getByRole('checkbox', { name }));
const click = async (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  run.mockClear();
  confirm.mockClear();
  reloadFencers.mockClear();
});

describe('tireurs', () => {
  it('inscription à la main par registerFencers, puis liste relue', async () => {
    view();
    type('fencer.last_name', 'Durand');
    type('fencer.first_name', 'Sam');
    await click('fencer.add');
    expect(run).toHaveBeenCalledWith('registerFencers', {
      competitionId: 'c1',
      fencers: [expect.objectContaining({ lastName: 'Durand', firstName: 'Sam' })],
    });
    expect(reloadFencers).toHaveBeenCalled();
  });

  it('modification par updateFencerDetails', async () => {
    view();
    await click('actions.edit Martin Lou');
    type('fencer.club', 'Club A');
    await click('actions.save');
    expect(run).toHaveBeenCalledWith('updateFencerDetails', {
      competitionId: 'c1',
      fencerId: 'a',
      details: { lastName: 'Martin', firstName: 'Lou', club: 'Club A', license: null },
    });
  });

  it('import par les lecteurs existants (ImportModal), XML ou FFE reconnus à la lecture', async () => {
    openImportFile.mockResolvedValue({ format: 'xml', filepath: 'a.xml', content: '<x/>' });
    view();
    await click('actions.import');
    expect(openImportFile).toHaveBeenCalledWith(expect.anything(), 'fff');
    fireEvent.click(await screen.findByText('do-import'));
    await waitFor(() =>
      expect(run).toHaveBeenCalledWith('registerFencers', {
        competitionId: 'c1',
        fencers: [expect.objectContaining({ lastName: 'Durand' })],
      })
    );
  });

  it('ni capitaine, ni assistants, ni figurants', () => {
    const { container } = view();
    expect(container.innerHTML).not.toMatch(/captain|capitaine|assistant|figurant/i);
  });
});

describe('prestations', () => {
  it('Kata : une action, une prestation par tireur coché, titre « Kata » et numéro, jamais un nom', async () => {
    view({ profile: KATA, performances: [perf({ order: 3 })] });
    expect(screen.queryByLabelText('artistic.performance_title')).toBeNull();
    check('Petit Lou');
    check('Martin Lou');
    await click('artistic.add_each');
    expect(run.mock.calls).toEqual([
      [
        'registerArtisticPerformance',
        { competitionId: 'c1', title: 'Kata 4', order: 4, fencerIds: ['a'] },
      ],
      [
        'registerArtisticPerformance',
        { competitionId: 'c1', title: 'Kata 5', order: 5, fencerIds: ['b'] },
      ],
    ]);
  });

  it('solo : libellé et numéro ; un seul coché ne se titre pas à la main', async () => {
    view();
    check('Martin Lou');
    type('artistic.performance_title', 'Martin');
    await click('artistic.add_performance');
    expect(run).not.toHaveBeenCalled();
    await click('artistic.add_each');
    expect(run).toHaveBeenCalledWith('registerArtisticPerformance', {
      competitionId: 'c1',
      title: 'pdf.choreo_format_solo 1',
      order: 1,
      fencerIds: ['a'],
    });
  });

  it('équipe : une prestation titrée du nom d’équipe, avec ses fencerIds', async () => {
    view();
    check('Martin Lou');
    check('Petit Lou');
    type('artistic.performance_title', 'Les Sabres');
    await click('artistic.add_performance');
    expect(run.mock.calls).toEqual([
      [
        'registerArtisticPerformance',
        { competitionId: 'c1', title: 'Les Sabres', fencerIds: ['a', 'b'] },
      ],
    ]);
  });

  it('effectif hors bornes : avertissement, inscription permise', async () => {
    view({ performances: [perf({ fencerIds: ['a'], category: 'duel' })] });
    expect(screen.getByText('artistic.fighters_too_few')).toBeInTheDocument();
    type('artistic.category', 'duel');
    expect(screen.getByRole('status')).toHaveTextContent('artistic.fighters_too_few');
    type('artistic.performance_title', 'Duo');
    await click('artistic.add_performance');
    expect(run).toHaveBeenCalledWith('registerArtisticPerformance', {
      competitionId: 'c1',
      title: 'Duo',
      fencerIds: [],
      category: 'duel',
    });
  });

  it('noms affichés à côté du titre', () => {
    view({ performances: [perf()] });
    expect(screen.getByRole('cell', { name: 'Martin Lou, Petit Lou' })).toBeInTheDocument();
  });

  it('sorties : withdrawn, excluded, cancelled après confirmation ; aucune suppression', async () => {
    view({ performances: [perf()] });
    for (const reason of ['withdrawal', 'exclusion', 'mistake']) {
      await click(`artistic.exit_${reason} Les Sabres`);
    }
    expect(run.mock.calls.map(c => [c[0], (c[1] as { status: string }).status])).toEqual([
      ['changeArtisticPerformanceStatus', 'withdrawn'],
      ['changeArtisticPerformanceStatus', 'excluded'],
      ['changeArtisticPerformanceStatus', 'cancelled'],
    ]);
    const row = screen.getByText('Les Sabres').closest('tr')!;
    expect(within(row).queryByRole('button', { name: /delete|supprim|remove/i })).toBeNull();
  });

  it('annulation : rien n’est écrit ; prestation publiée : aucune sortie', async () => {
    confirm.mockResolvedValueOnce(false);
    view({ performances: [perf()] });
    await click('artistic.exit_mistake Les Sabres');
    expect(run).not.toHaveBeenCalled();
    view({ performances: [perf({ performanceId: 'p2', title: 'Publiée', status: 'published' })] });
    expect(screen.queryByRole('button', { name: 'artistic.exit_mistake Publiée' })).toBeNull();
  });
});

describe('chorégraphie déclarée (docs/adr/0127 § 4)', () => {
  const open = async (over: object = {}, profile?: never) => {
    view({
      ...(profile ? { profile } : {}),
      performances: [perf({ canDeclareElements: true, ...over })],
    });
    const kata = profile !== undefined && 'kata' in (profile as object);
    await click(`artistic.declare_${kata ? 'kata' : 'choreography'} Les Sabres`);
  };
  const sent = () => run.mock.calls[0][1] as { declared: object; fencerIds?: string[] };

  it('prestation figée par le moteur : ni déclaration, ni fichier', () => {
    view({ performances: [perf({ canDeclareElements: false })] });
    expect(screen.queryByRole('button', { name: /declare_choreography|attach_chore/ })).toBeNull();
  });

  it('Kata, individuel : ni opposition ni combattants ; les valeurs d’un fichier sont gardées', async () => {
    const declared = { durationMs: null, oppositionMs: 5000, phrases: 3, fighters: 1 };
    view({
      profile: {
        ...(KATA as object),
        programs: ['run1'],
        kata: { cells: [{ id: 'c1', label: 'C1' }] },
      } as never,
      performances: [perf({ canDeclareElements: true, fencerIds: ['a'], declared })],
    });
    await click('artistic.declare_kata Les Sabres');
    expect(screen.getByRole('heading', { name: /artistic.declare_kata/ })).toBeInTheDocument();
    expect(screen.queryByLabelText('artistic.time_manual_opposition')).toBeNull();
    expect(screen.queryByLabelText('artistic.declared_fighters')).toBeNull();
    expect(screen.getByLabelText('artistic.time_manual_duration')).toBeInTheDocument();
    await click('artistic.declare_elements');
    expect(sent().declared).toMatchObject(declared);
  });

  it('fichier rattaché à la prestation de la ligne', async () => {
    view({ performances: [perf({ canDeclareElements: true })] });
    await click('artistic.attach_chore Les Sabres');
    expect(importFiles).toHaveBeenCalledWith('p1');
  });

  it('durées, phrases, difficulté et programme ; participants envoyés seulement si demandé', async () => {
    await open({}, { ...(LASER as object), programs: ['technique', 'free'] } as never);
    type('artistic.time_manual_duration', '3:05');
    type('artistic.declared_phrases', '2');
    type('artistic.difficulty 2', 'complex');
    type('artistic.program 1', 'free');
    await click('artistic.declare_elements');
    expect(run).toHaveBeenCalledWith('declareArtisticChoreography', {
      competitionId: 'c1',
      performanceId: 'p1',
      declared: {
        durationMs: 185_000,
        oppositionMs: null,
        phrases: 2,
        fighters: 2,
        phraseList: [
          { difficulty: null, program: 'free' },
          { difficulty: 'complex', program: null },
        ],
      },
    });
  });

  it('participants remplacés par les tireurs cochés', async () => {
    await open();
    check('Martin Lou');
    fireEvent.click(screen.getByLabelText('artistic.declared_use_checked'));
    await click('artistic.declare_elements');
    expect(sent().fencerIds).toEqual(['a']);
  });

  it('valeur déjà déclarée : gardée exacte si elle n’est pas touchée ; temps illisible : rien ne part', async () => {
    const declared = { durationMs: 90_400, oppositionMs: null, phrases: 250, fighters: 3 };
    await open({ declared });
    type('artistic.time_manual_opposition', 'abc');
    expect(screen.getByRole('button', { name: 'artistic.declare_elements' })).toBeDisabled();
    type('artistic.time_manual_opposition', '');
    await click('artistic.declare_elements');
    expect(sent().declared).toEqual(declared);
  });

  it('Kata : ordre des formes et connexions, sans phrase', async () => {
    const cells = ['c1', 'c2', 'c3'].map(id => ({ id, label: id.toUpperCase() }));
    await open({}, { ...(KATA as object), programs: ['run1', 'run2'], kata: { cells } } as never);
    expect(screen.queryByLabelText('artistic.declared_phrases')).toBeNull();
    await click('artistic.tie_up C2');
    fireEvent.click(screen.getAllByLabelText('artistic.kata_connection')[0]);
    await click('artistic.declare_elements');
    expect(sent().declared).toMatchObject({
      phrases: 0,
      cells: [
        { form: 'F2', connected: true },
        { form: 'F1', connected: false },
        { form: 'F3', connected: false },
      ],
    });
  });
});
