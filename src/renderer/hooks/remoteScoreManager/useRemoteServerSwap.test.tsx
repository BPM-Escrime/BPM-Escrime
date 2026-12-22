// @vitest-environment jsdom
/**
 * Inversion rouge/vert d'une piste depuis le poste (#2908) : succès affiché seulement après la
 * réponse de la commande (ADR-0005), erreur affichée sinon.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const showToast = vi.fn();
const remoteApi = {
  getSession: vi.fn(),
  getServerInfo: vi.fn(),
  startServer: vi.fn(),
  stopServer: vi.fn(),
  startSession: vi.fn(),
  toggleArenaSwap: vi.fn(),
};

vi.mock('../../api/remoteApi', () => ({ useRemoteApi: () => remoteApi }));
vi.mock('../../components/remote/useArenaThemes', () => ({
  useArenaThemes: () => ({ arenaThemes: {}, savedThemes: [] }),
}));
vi.mock('../../components/Toast', () => ({ useToast: () => ({ showToast }) }));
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

import { useRemoteServerState } from './useRemoteServerState';
import { useRemoteServerActions } from './useRemoteServerActions';

const makeCtx = (over: Record<string, unknown> = {}) => ({
  competition: { id: 'c1' },
  pools: [{ id: 'p0', number: 1 }],
  tableauMatches: [],
  consolationBrackets: [],
  initialStripCount: 1,
  onStartRemote: vi.fn(),
  onStopRemote: vi.fn(),
  onServerStarted: vi.fn(),
  isRemoteActive: true,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  remoteApi.getSession.mockResolvedValue({ success: false, error: 'remote_not_started' });
});

describe('swapArenaColors', () => {
  const setup = () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => {
      const state = useRemoteServerState(ctx as never);
      return useRemoteServerActions({ ...ctx, ...state } as never);
    });
    return result;
  };

  it('succès : commande envoyée, toast de succès après la réponse', async () => {
    remoteApi.startServer.mockResolvedValue({ success: false, error: 'remote_already_started' });
    remoteApi.toggleArenaSwap.mockResolvedValue({ success: true });
    const result = setup();
    await act(async () => {
      await result.current.swapArenaColors(2);
    });
    expect(remoteApi.toggleArenaSwap).toHaveBeenCalledWith('c1', 'arena2');
    expect(showToast).toHaveBeenCalledWith('rsm.colors_swapped', 'success');
  });

  it('échec : toast d’erreur, pas de succès affiché', async () => {
    remoteApi.startServer.mockResolvedValue({ success: false, error: 'remote_already_started' });
    remoteApi.toggleArenaSwap.mockResolvedValue({ success: false, error: 'strip_not_found' });
    showToast.mockClear();
    const result = setup();
    showToast.mockClear();
    await act(async () => {
      await result.current.swapArenaColors(2);
    });
    expect(showToast).not.toHaveBeenCalledWith('rsm.colors_swapped', 'success');
    expect(showToast.mock.calls.at(-1)?.[1]).toBe('error');
  });
});
