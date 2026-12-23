/**
 * join_arena (docs/adr/0105) : booléen `interrupted` à tous, motif à la seule tablette arbitre.
 */
import { describe, expect, it, vi } from 'vitest';
import { setupSocketHandlers, type SocketHandlersContext } from './socketHandlers';

function join(role?: string) {
  const handlers = new Map<string, (data: unknown) => void>();
  const socket = {
    id: 's1',
    data: {},
    handshake: { address: '127.0.0.1', headers: {} },
    on: (event: string, h: (data: unknown) => void) => handlers.set(event, h),
    emit: vi.fn(),
    join: vi.fn(),
    disconnect: vi.fn(),
  };
  let connect: (s: unknown) => void = () => {};
  const none = new Map();
  setupSocketHandlers({
    io: { sockets: { sockets: new Map() }, on: (_e: string, h: typeof connect) => (connect = h) },
    session: null,
    socketsPerIp: new Map(),
    MAX_SOCKETS_PER_IP: 50,
    checkArenaAuth: () => true,
    getArena: () => ({
      id: 'arena1',
      number: 1,
      status: 'in_progress',
      currentMatch: { id: 'm1', poolId: 'p1' },
      interruption: { motive: 'material' },
      interruptionMatchId: 'm1',
    }),
    arenaThemeOverrides: none,
    arenaScreenThemes: none,
    arenaCards: none,
    arenaRefereeSelected: none,
    arenaEventBuffer: none,
    sessionMatches: [],
    getSessionReferees: () => [],
    announced: { forArena: () => null },
    logDiag: (m: string) => {
      throw new Error(m);
    },
  } as unknown as SocketHandlersContext);
  connect(socket);
  handlers.get('join_arena')!({ arenaId: 'arena1', role });
  return socket.emit.mock.calls;
}

describe('join_arena : combat interrompu (ADR-0105)', () => {
  it('écran : `interrupted` sans motif', () => {
    const calls = join();
    expect(calls).toEqual([
      ['arena:arena1:update', expect.objectContaining({ interrupted: true })],
    ]);
    expect(JSON.stringify(calls)).not.toContain('material');
  });

  it('tablette arbitre : motif et combat', () => {
    expect(join('referee')).toContainEqual([
      'arena:arena1:interruption',
      { motive: 'material', matchId: 'm1' },
    ]);
  });
});
