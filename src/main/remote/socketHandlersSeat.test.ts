/**
 * Un appareil d'arbitrage par piste (#2921, ADR-0101) : refus à la jonction des pistes,
 * après authentification ; accès multi-points et entraînement sans verrou.
 */
import { describe, expect, it, vi } from 'vitest';
import { setupSocketHandlers, type SocketHandlersContext } from './socketHandlers';
import { updateMultiAccess, type SessionSettingsContext } from './sessionSettings';

interface Options {
  multi?: boolean;
  training?: boolean;
  auth?: boolean;
}

function server(options: Options = {}) {
  const sockets = new Map<string, ReturnType<typeof fakeSocket>>();
  let connect: (s: unknown) => void = () => {};
  const ctx = {
    io: {
      sockets: { sockets },
      on: (_e: string, h: (s: unknown) => void) => (connect = h),
    },
    sessionMultiAccess: options.multi ?? false,
    isTrainingMode: options.training ?? false,
    session: null,
    socketsPerIp: new Map(),
    MAX_SOCKETS_PER_IP: 50,
    checkArenaAuth: () => options.auth ?? true,
    getArena: () => undefined,
    getPublicTeamArenaState: () => null,
    teamArenaState: new Map(),
    logDiag: () => {},
  } as unknown as SocketHandlersContext;
  setupSocketHandlers(ctx);
  const add = (id: string) => {
    const socket = fakeSocket(id);
    sockets.set(id, socket);
    connect(socket);
    return socket;
  };
  return { ctx, add };
}

function fakeSocket(id: string) {
  const handlers = new Map<string, (data: unknown) => void>();
  const socket = {
    id,
    connected: true,
    data: {} as { refereeSeat?: string },
    handshake: { address: '127.0.0.1', headers: {} },
    on: (event: string, h: (data: unknown) => void) => {
      handlers.set(event, h);
    },
    emit: vi.fn(),
    join: vi.fn(),
    disconnect: vi.fn(() => {
      socket.connected = false;
    }),
    send: (event: string, data: unknown) => handlers.get(event)!(data),
  };
  return socket;
}

const join = (arenaId: string, deviceId: string, role = 'referee') => ({ arenaId, role, deviceId });

describe.each([
  ['join_arena', 'arena'],
  ['join_team_arena', 'team-arena'],
])('%s : une place par piste (ADR-0101)', (event, room) => {
  it('second appareil refusé ; même appareil et spectateur admis', () => {
    const { add } = server();
    const first = add('s1');
    first.send(event, join('arena1', 'tab-1'));
    const second = add('s2');
    second.send(event, join('arena1', 'tab-2'));
    expect(second.emit).toHaveBeenCalledWith('arena_busy');
    expect(second.disconnect).toHaveBeenCalled();
    expect(second.join).not.toHaveBeenCalled();
    const reload = add('s3');
    reload.send(event, join('arena1', 'tab-1'));
    expect(reload.join).toHaveBeenCalledWith(`${room}:arena1`);
    const viewer = add('s4');
    viewer.send(event, join('arena1', 'tab-4', 'spectator'));
    expect(viewer.join).toHaveBeenCalledWith(`${room}:arena1`);
  });

  it('sous-pistes distinctes : une place chacune', () => {
    const { add } = server();
    add('s1').send(event, join('arena1', 'tab-1'));
    const other = add('s2');
    other.send(event, join('arena1-2', 'tab-2'));
    expect(other.disconnect).not.toHaveBeenCalled();
  });

  it('accès multi-points ou entraînement : plusieurs appareils', () => {
    for (const options of [{ multi: true }, { training: true }]) {
      const { add } = server(options);
      add('s1').send(event, join('arena1', 'tab-1'));
      const second = add('s2');
      second.send(event, join('arena1', 'tab-2'));
      expect(second.disconnect).not.toHaveBeenCalled();
    }
  });

  it('sans authentification : refusé avant de prendre la place', () => {
    const { add } = server({ auth: false });
    const socket = add('s1');
    socket.send(event, join('arena1', 'tab-1'));
    expect(socket.emit).toHaveBeenCalledWith('auth_error', expect.anything());
    expect(socket.data.refereeSeat).toBeUndefined();
  });
});

describe('accès multi-points coupé (ADR-0101)', () => {
  it('déconnecte les appareils en trop', () => {
    const { ctx, add } = server({ multi: true });
    const first = add('s1');
    first.send('join_arena', join('arena1', 'tab-1'));
    const second = add('s2');
    second.send('join_arena', join('arena1', 'tab-2'));
    updateMultiAccess(
      { ...ctx, session: {}, isTrainingMode: false } as unknown as SessionSettingsContext,
      false
    );
    expect(first.disconnect).not.toHaveBeenCalled();
    expect(second.disconnect).toHaveBeenCalled();
  });
});
