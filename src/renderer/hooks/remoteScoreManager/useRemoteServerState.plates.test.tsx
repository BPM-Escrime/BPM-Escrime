// @vitest-environment jsdom
/**
 * Tablettes : les matchs de la consolante vont aux pistes comme ceux du tableau, au démarrage de
 * la session et à chaque changement (docs/adr/0078, « Arbitres, pistes, tablettes … comptent les
 * matchs de la consolante comme ceux du tableau »).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const remote = vi.hoisted(() => ({
  getSession: vi.fn(),
  getServerInfo: vi.fn(),
  startServer: vi.fn(),
  startSession: vi.fn(),
  refreshDeMatches: vi.fn(),
  updateMultiAccess: vi.fn(),
  syncPoolMatches: vi.fn(),
  onActivity: vi.fn(),
}));
vi.mock('../../api/remoteApi', () => ({
  // Les autres méthodes répondent sans rien faire
  useRemoteApi: () =>
    new Proxy(remote, {
      get: (target, key: string) =>
        (target as Record<string, unknown>)[key] ?? vi.fn(async () => ({ success: true })),
    }),
}));
vi.mock('../../components/remote/useArenaThemes', () => ({
  useArenaThemes: () => ({ arenaThemes: {}, savedThemes: [] }),
}));
vi.mock('../../components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../useRemoteNetworkSettings', () => ({
  useRemoteNetworkSettings: () => ({
    useHttps: true,
    remotePort: 8066,
    networkInterfaces: [],
    selectedInterface: '0.0.0.0',
    setUseHttps: vi.fn(),
    setCertFingerprint: vi.fn(),
    setRemotePort: vi.fn(),
    setSelectedInterface: vi.fn(),
  }),
}));
vi.mock('../useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('../useStripAvailability', () => ({
  useStripAvailability: (sel: (s: { unavailable: Set<number> }) => unknown) =>
    sel({ unavailable: new Set() }),
}));
vi.mock('../../components/remote/remoteViewMode', () => ({
  useRemoteViewMode: () => ['simple', vi.fn()],
}));
vi.mock('../useKioskTheme', () => ({
  useKioskTheme: () => ({ kioskTheme: null, kioskPreset: 'default' }),
}));
vi.mock('../../components/remote/cyranoSettings', () => ({ autoStartCyrano: vi.fn() }));

import { useRemoteServerState } from './useRemoteServerState';
import { stationElectron } from '../../testUtils/stationBridge';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import type { Fencer } from '../../../shared/types';

const f = (id: string) => ({ id, lastName: id, firstName: '' }) as unknown as Fencer;
const match = (id: string, over: Partial<TableauMatch> = {}) =>
  ({
    id,
    round: 2,
    position: 0,
    fencerA: f(`${id}a`),
    fencerB: f(`${id}b`),
    scoreA: null,
    scoreB: null,
    winner: null,
    isBye: false,
    ...over,
  }) as TableauMatch;

const plates = [
  {
    matches: [
      match('plate-2-0'),
      match('plate-2-1', { winner: f('plate-2-1a') }),
      match('plate-2-2', { fencerB: null }),
    ],
  },
];

const setup = (withPlates: typeof plates | undefined) =>
  renderHook(() =>
    useRemoteServerState({
      competition: { id: 'c1' },
      pools: [],
      tableauMatches: [match('t-2-0')],
      consolationBrackets: [],
      plates: withPlates,
      isRemoteActive: true,
      initialStripCount: 2,
    } as never)
  );

const idsOf = (matches: unknown) => (matches as Array<{ id?: string }>).map(m => m.id);

beforeEach(() => {
  localStorage.clear();
  (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({});
  for (const fn of Object.values(remote)) fn.mockReset();
  // Abonnement : rend la fonction de désabonnement
  remote.onActivity.mockReturnValue(() => {});
  remote.getSession.mockResolvedValue({ success: false });
  remote.startServer.mockResolvedValue({
    success: true,
    serverInfo: { url: 'https://x:8066', port: 8066 },
  });
  remote.startSession.mockResolvedValue({
    success: true,
    session: { competitionId: 'c1', strips: [], isRunning: true },
  });
  remote.refreshDeMatches.mockResolvedValue({ success: true });
});

describe('useRemoteServerState : consolante sur les tablettes (ADR-0078)', () => {
  it('démarrage de session : matchs à jouer de la consolante avec ceux du tableau', async () => {
    setup(plates);
    await waitFor(() => expect(remote.startSession).toHaveBeenCalled());
    const matches = remote.startSession.mock.calls[0][2];
    // Seuls les matchs à jouer (sans vainqueur, deux tireurs) partent aux pistes
    expect(idsOf(matches)).toEqual(['t-2-0', 'plate-2-0']);
    expect(matches.every((m: { isTableau: boolean }) => m.isTableau)).toBe(true);
  });

  it('matchs de tableau en attente : ceux de la consolante suivent le tableau', async () => {
    setup(plates);
    await waitFor(() => expect(remote.startSession).toHaveBeenCalled());
    await waitFor(() => expect(remote.refreshDeMatches).toHaveBeenCalled());
    const [competitionId, pending] = remote.refreshDeMatches.mock.calls[0];
    expect(competitionId).toBe('c1');
    expect(idsOf(pending)).toEqual(['t-2-0', 'plate-2-0']);
  });

  it('sans consolante : seulement le tableau', async () => {
    setup(undefined);
    await waitFor(() => expect(remote.startSession).toHaveBeenCalled());
    expect(idsOf(remote.startSession.mock.calls[0][2])).toEqual(['t-2-0']);
    await act(async () => {});
  });
});

describe('useRemoteServerState : accès multi-points (ADR-0101)', () => {
  it('réglage retenu renvoyé après le démarrage de session', async () => {
    localStorage.setItem('bellepoule-remote-multi-access-c1', 'true');
    setup(undefined);
    await waitFor(() => expect(remote.updateMultiAccess).toHaveBeenCalledWith('c1', true));
  });

  it('réglage choisi à l’écran retenu par épreuve', async () => {
    const { result } = setup(undefined);
    await waitFor(() => expect(remote.startSession).toHaveBeenCalled());
    act(() => result.current.setMultiAccess(true));
    expect(localStorage.getItem('bellepoule-remote-multi-access-c1')).toBe('true');
    expect(localStorage.getItem('bellepoule-remote-multi-access-c2')).toBeNull();
    await act(async () => {});
  });

  it('sans réglage : un appareil par piste, rien envoyé', async () => {
    setup(undefined);
    await waitFor(() => expect(remote.startSession).toHaveBeenCalled());
    await act(async () => {});
    expect(remote.updateMultiAccess).not.toHaveBeenCalled();
  });
});
