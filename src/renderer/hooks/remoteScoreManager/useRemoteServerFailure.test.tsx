// @vitest-environment jsdom
/**
 * Saisie distante sans serveur (#2423) : un démarrage refusé (port occupé…) ne laisse pas
 * l'écran « actif », et « Arrêter » sur un serveur absent remet l'écran à l'état arrêté.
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

describe('démarrage refusé', () => {
  it('port occupé : l’écran repasse à l’état inactif', async () => {
    remoteApi.startServer.mockResolvedValue({ success: false, error: 'port_in_use', port: 8066 });
    const ctx = makeCtx();
    renderHook(() => useRemoteServerState(ctx as never));
    await waitFor(() => expect(ctx.onStopRemote).toHaveBeenCalledTimes(1));
    expect(showToast).toHaveBeenCalledWith('Erreur: port_in_use', 'error');
    expect(remoteApi.startSession).not.toHaveBeenCalled();
  });

  it('déjà démarré (sans session) : l’écran reste actif', async () => {
    remoteApi.startServer.mockResolvedValue({ success: false, error: 'remote_already_started' });
    const ctx = makeCtx();
    renderHook(() => useRemoteServerState(ctx as never));
    await waitFor(() => expect(showToast).toHaveBeenCalled());
    expect(ctx.onStopRemote).not.toHaveBeenCalled();
  });
});

describe('arrêt', () => {
  const setup = () => {
    const ctx = makeCtx();
    const { result } = renderHook(() => {
      const state = useRemoteServerState(ctx as never);
      return useRemoteServerActions({ ...ctx, ...state } as never);
    });
    return { ctx, result };
  };

  it('serveur absent (remote_not_started) : écran remis à l’état arrêté', async () => {
    remoteApi.startServer.mockResolvedValue({ success: false, error: 'remote_already_started' });
    remoteApi.stopServer.mockResolvedValue({ success: false, error: 'remote_not_started' });
    const { ctx, result } = setup();
    await act(async () => {
      await result.current.handleStopRemote();
    });
    expect(ctx.onStopRemote).toHaveBeenCalledTimes(1);
  });

  it('autre erreur d’arrêt : l’écran reste actif', async () => {
    remoteApi.startServer.mockResolvedValue({ success: false, error: 'remote_already_started' });
    remoteApi.stopServer.mockResolvedValue({ success: false, error: 'internal' });
    const { ctx, result } = setup();
    await act(async () => {
      await result.current.handleStopRemote();
    });
    expect(ctx.onStopRemote).not.toHaveBeenCalled();
  });
});
