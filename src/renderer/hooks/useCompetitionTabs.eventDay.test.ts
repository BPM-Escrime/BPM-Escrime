// @vitest-environment jsdom
/**
 * Création depuis une Journée (#2369) : épreuve créée par createCompetition, rattachée à la
 * journée (assignCompetitionToDay) avant la mise à jour de la liste, onglet non ouvert ; sans
 * journée : rien n'est rattaché, l'onglet s'ouvre.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const { call } = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('../api/BpmClientContext', () => ({ useBpmClient: () => ({ call }) }));
vi.mock('../api/remoteApi', () => ({ useRemoteApi: () => ({}) }));
vi.mock('../api/filesApi', () => ({ useFilesApi: () => ({}), saveCompetitionFile: vi.fn() }));
vi.mock('../platform/PlatformContext', () => ({ usePlatform: () => ({}) }));
const { applyFederalImport } = vi.hoisted(() => ({
  applyFederalImport: vi.fn(async () => ({ fencers: 2, teams: 0, referees: 0 })),
}));
vi.mock('../services/federalCreation', () => ({ applyFederalImport }));
vi.mock('../api/competitionMapping', () => ({
  loadCompetition: vi.fn(async (_c: unknown, id: string) => ({ id, title: 'T', settings: {} })),
}));

import { creationHandler, useCompetitionTabs } from './useCompetitionTabs';

const setup = () => {
  const order: string[] = [];
  call.mockImplementation(async (op: string) => {
    order.push(op);
    return op === 'createCompetition' ? { competitionId: 'new' } : {};
  });
  const actions = {
    setCompetitions: vi.fn(() => order.push('list')),
    setOpenCompetitions: vi.fn(),
    setActiveTabId: vi.fn(),
    setCurrentCompetition: vi.fn(),
    setView: vi.fn(),
    setShowNewCompetitionModal: vi.fn(),
  };
  const { result } = renderHook(() =>
    useCompetitionTabs({
      openCompetitions: [],
      activeTabId: null,
      currentCompetition: null,
      ...actions,
      showToast: vi.fn(),
      showActionableError: vi.fn(),
      runOperation: (_k: string, task: () => Promise<unknown>) => task(),
      confirm: vi.fn(),
    } as never)
  );
  return { result, actions, order };
};

beforeEach(() => call.mockReset());

describe('useCompetitionTabs : création depuis une Journée (#2369)', () => {
  it('rattachée à la journée avant la liste, onglet non ouvert', async () => {
    const { result, actions, order } = setup();
    await act(() =>
      result.current.handleCreateCompetition({ title: 'M20' }, undefined, { dayId: 'd1' })
    );
    expect(call).toHaveBeenCalledWith('assignCompetitionToDay', {
      competitionId: 'new',
      dayId: 'd1',
    });
    expect(order.indexOf('assignCompetitionToDay')).toBeLessThan(order.indexOf('list'));
    expect(actions.setActiveTabId).not.toHaveBeenCalled();
    expect(actions.setView).not.toHaveBeenCalled();
    expect(actions.setShowNewCompetitionModal).toHaveBeenCalledWith(false);
  });

  it('création ordinaire : pas de rattachement, onglet ouvert', async () => {
    const { result, actions } = setup();
    await act(() => result.current.handleCreateCompetition({ title: 'M20' }));
    expect(call).not.toHaveBeenCalledWith('assignCompetitionToDay', expect.anything());
    expect(actions.setActiveTabId).toHaveBeenCalledWith('new');
    expect(actions.setView).toHaveBeenCalledWith('competition');
  });

  it('formule proposée et import fédéral transmis à la création dans la journée (ADR-0047)', async () => {
    const { result } = setup();
    const settings = {
      formula: { version: 2, phases: [] },
      formulaOrigin: { templateId: 'ffe/x' },
    };
    const imported = { fencers: [{ id: 'f' }], teams: [], referees: [] } as never;
    await act(() =>
      result.current.handleCreateCompetition({ title: 'M20', settings } as never, imported, {
        dayId: 'd1',
      })
    );
    expect(call).toHaveBeenCalledWith(
      'createCompetition',
      expect.objectContaining({ title: 'M20', settings })
    );
    expect(applyFederalImport).toHaveBeenCalledWith(expect.anything(), 'new', imported, 3);
    expect(call).toHaveBeenCalledWith('assignCompetitionToDay', {
      competitionId: 'new',
      dayId: 'd1',
    });
  });
});

describe('creationHandler (fenêtre de création → création, #2369)', () => {
  it('données et import transmis tels quels, journée ajoutée, puis done', async () => {
    const create = vi.fn(async () => undefined);
    const done = vi.fn();
    const data = { title: 'M20', settings: { formulaOrigin: { templateId: 'ffe/x' } } } as never;
    const imported = { fencers: [] } as never;
    creationHandler(create, 'd1', done)(data, imported);
    expect(create).toHaveBeenCalledWith(data, imported, { dayId: 'd1' });
    await vi.waitFor(() => expect(done).toHaveBeenCalled());
    creationHandler(create, null, done)(data);
    expect(create).toHaveBeenLastCalledWith(data, undefined, undefined);
  });
});

describe('useCompetitionTabs : épreuve artistique (docs/adr/0088)', () => {
  it('createCompetition puis setArtisticProfile, avant la liste', async () => {
    const { result, order } = setup();
    await act(() =>
      result.current.handleCreateCompetition({ title: 'Chorégraphies' }, undefined, {
        artisticProfileId: 'laser-asl-ffe-2026-2027',
      })
    );
    expect(call).toHaveBeenCalledWith('setArtisticProfile', {
      competitionId: 'new',
      profileId: 'laser-asl-ffe-2026-2027',
    });
    expect(order.indexOf('createCompetition')).toBeLessThan(order.indexOf('setArtisticProfile'));
    expect(order.indexOf('setArtisticProfile')).toBeLessThan(order.indexOf('list'));
  });

  it('jury composé J1…Jn après setArtisticProfile, président noteur ou non (ADR-0127 § 2)', async () => {
    for (const [presidentScores, presidentId] of [
      [true, 'J1'],
      [false, 'P'],
    ] as const) {
      call.mockReset();
      const { result, order } = setup();
      await act(() =>
        result.current.handleCreateCompetition({ title: 'Chorégraphies' }, undefined, {
          artisticProfileId: 'laser-asl-ffe-2026-2027',
          artisticJury: { count: 3, presidentScores },
        })
      );
      expect(call).toHaveBeenCalledWith('composeArtisticJury', {
        competitionId: 'new',
        judgeIds: ['J1', 'J2', 'J3'],
        presidentId,
      });
      expect(order.indexOf('setArtisticProfile')).toBeLessThan(
        order.indexOf('composeArtisticJury')
      );
    }
  });

  it('épreuve sportive : aucun profil posé', async () => {
    const { result } = setup();
    await act(() => result.current.handleCreateCompetition({ title: 'M20' }));
    expect(call).not.toHaveBeenCalledWith('setArtisticProfile', expect.anything());
  });

  it('creationHandler fusionne journée et profil artistique', () => {
    const create = vi.fn(async () => undefined);
    const done = vi.fn();
    creationHandler(create, 'd1', done)({ title: 'X' }, undefined, { artisticProfileId: 'p' });
    expect(create).toHaveBeenCalledWith({ title: 'X' }, undefined, {
      dayId: 'd1',
      artisticProfileId: 'p',
    });
    creationHandler(create, null, done)({ title: 'Y' });
    expect(create).toHaveBeenLastCalledWith({ title: 'Y' }, undefined, undefined);
  });
});
