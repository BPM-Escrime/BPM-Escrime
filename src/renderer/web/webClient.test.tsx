// @vitest-environment jsdom
/**
 * Client d'API de l'application web (#2578, ADR-0060 lot 5, ADR-0020) : WsClient ouvre /api de la
 * même origine, cookie compris, sans jeton dans la page ; l'entrée `web` lui passe ce client.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const socket = { on: vi.fn(), off: vi.fn(), emit: vi.fn(), connected: false, disconnect: vi.fn() };
const io = vi.fn(() => socket);
vi.mock('socket.io-client', () => ({ io: (...args: unknown[]) => io(...(args as [])) }));

beforeEach(() => {
  io.mockClear();
});

describe('client d’API de l’application web (ADR-0060 lot 5)', () => {
  it('createWsClient : /api de la même origine, cookie inclus, aucun jeton', async () => {
    const { createWsClient } = await import('../api/WsClient');
    createWsClient();
    expect(io).toHaveBeenCalledTimes(1);
    const [url, options] = io.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(url).toBe(`${window.location.origin}/api`);
    expect(options.withCredentials).toBe(true);
    expect(options).not.toHaveProperty('auth');
    expect(options).not.toHaveProperty('extraHeaders');
  });
});
