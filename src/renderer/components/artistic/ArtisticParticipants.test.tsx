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
      chore={{ importFiles: vi.fn(), busy: false, report: [] }}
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
    type('fencer.add fencer.last_name', 'Durand');
    type('fencer.add fencer.first_name', 'Sam');
    await click('fencer.add');
    expect(run).toHaveBeenCalledWith('registerFencers', {
      competitionId: 'c1',
      fencers: [expect.objectContaining({ lastName: 'Durand', firstName: 'Sam' })],
    });
    expect(reloadFencers).toHaveBeenCalled();
  });

  it('modification par updateFencerDetails', async () => {
    view();
    await click('artistic.edit_fencer Martin Lou');
    type('artistic.edit_fencer fencer.club', 'Club A');
    await click('artistic.confirm');
    expect(run).toHaveBeenCalledWith('updateFencerDetails', {
      competitionId: 'c1',
      fencerId: 'a',
      details: { lastName: 'Martin', firstName: 'Lou', club: 'Club A', license: null },
    });
  });

  it('import par les lecteurs existants (ImportModal), XML ou FFE', async () => {
    openImportFile.mockResolvedValue({ format: 'xml', filepath: 'a.xml', content: '<x/>' });
    view();
    await click('artistic.import_xml');
    expect(openImportFile).toHaveBeenCalledWith(expect.anything(), 'xml');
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
      title: 'artistic.solo_label 1',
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
