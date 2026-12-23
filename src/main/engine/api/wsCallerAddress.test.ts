/**
 * Adresse du navigateur transmise à la commande de l'assistant (docs/adr/0099 § 3) : le socket
 * d'un compte porte son adresse réseau jusqu'au contexte des commandes.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io, type Socket as ClientSocket } from 'socket.io-client';
import type { StationAccount } from '../../../shared/domain/stations/roles';
import type { CommandContext } from '../commands/context';
import { normalizeAddress } from '../../../shared/domain/stations/networkGuard';
import { registerWsApi, WS_API_EVENTS, WS_API_NAMESPACE } from './wsAdapter';

let http: HttpServer;
let server: Server;
let client: ClientSocket;

afterEach(async () => {
  client?.close();
  await new Promise<void>(r => server.close(() => r()));
});

describe("adresse de l'appelant (ADR-0099 § 3)", () => {
  it("accountContext reçoit l'adresse du socket du compte", async () => {
    const seen: (string | undefined)[] = [];
    const ctx = { db: {} } as unknown as CommandContext;
    const admin: StationAccount = { id: 'a1', role: 'admin', competitionIds: [] };
    http = createServer();
    server = new Server(http);
    registerWsApi(server.of(WS_API_NAMESPACE), ctx, {
      competitionId: undefined as never,
      authenticate: () => ({ kind: 'account', accountId: 'a1', sessionId: 's1' }),
      account: () => admin,
      serverMode: true,
      accountContext: (_author, address) => {
        seen.push(address);
        return { ...ctx, callerAddress: address };
      },
    });
    await new Promise<void>(r => http.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${(http.address() as { port: number }).port}${WS_API_NAMESPACE}`;
    client = io(url, { transports: ['websocket'], auth: { token: 'x' }, reconnection: false });
    await new Promise<void>(r => client.once('connect', () => r()));
    await new Promise(r => client.emit(WS_API_EVENTS.invoke, 'getFirstSetup', {}, r));
    expect(seen.map(a => normalizeAddress(a))).toContain('127.0.0.1');
  });
});
