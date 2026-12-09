// @vitest-environment jsdom
/**
 * Multi-écrans (ADR-0061) : retirer un onglet (détachement) ne ferme pas l'épreuve ;
 * fermer l'épreuve (croix de l'onglet ou de la fenêtre détachée) arrête la saisie distante.
 */
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

const { stopServer } = vi.hoisted(() => ({ stopServer: vi.fn(async () => undefined) }));
vi.mock('../api/BpmClientContext', () => ({ useBpmClient: () => ({ call: vi.fn() }) }));
vi.mock('../api/remoteApi', () => ({ useRemoteApi: () => ({ stopServer }) }));
vi.mock('../api/filesApi', () => ({ useFilesApi: () => ({}), saveCompetitionFile: vi.fn() }));
vi.mock('../platform/PlatformContext', () => ({ usePlatform: () => ({}) }));
vi.mock('../services/federalCreation', () => ({ applyFederalImport: vi.fn() }));
vi.mock('../api/competitionMapping', () => ({ loadCompetition: vi.fn() }));

import { useCompetitionTabs } from './useCompetitionTabs';

const competition = (id: string) => ({ id, title: id });
const setup = () => {
  const actions = {
    setCompetitions: vi.fn(),
    setOpenCompetitions: vi.fn(),
    setActiveTabId: vi.fn(),
    setCurrentCompetition: vi.fn(),
    setView: vi.fn(),
    setShowNewCompetitionModal: vi.fn(),
  };
  const { result } = renderHook(() =>
    useCompetitionTabs({
      openCompetitions: [
        { competition: competition('a'), isDirty: false },
        { competition: competition('b'), isDirty: false },
      ],
      activeTabId: 'b',
      currentCompetition: competition('b'),
      ...actions,
      showToast: vi.fn(),
      showActionableError: vi.fn(),
      runOperation: (_k: string, task: () => Promise<unknown>) => task(),
      confirm: vi.fn(),
    } as never)
  );
  return { result, actions };
};

describe('useCompetitionTabs : onglet détaché (ADR-0061)', () => {
  it('removeTab retire l’onglet sans arrêter la saisie distante', () => {
    stopServer.mockClear();
    const { result, actions } = setup();
    result.current.removeTab('b');
    expect(actions.setOpenCompetitions).toHaveBeenCalledWith([
      { competition: competition('a'), isDirty: false },
    ]);
    expect(actions.setActiveTabId).toHaveBeenCalledWith('a');
    expect(stopServer).not.toHaveBeenCalled();
  });

  it('releaseCompetition (épreuve fermée) arrête la saisie distante', () => {
    stopServer.mockClear();
    const { result } = setup();
    result.current.releaseCompetition('b');
    expect(stopServer).toHaveBeenCalledWith('b');
  });
});
