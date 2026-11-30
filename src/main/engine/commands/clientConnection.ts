/**
 * BPM - Escrime - Poste client (#1982, docs/adr/0029, lot 4)
 * getServerCertificate, connectServer, disconnectServer, getClientConnection,
 * onClientConnection : fonction du poste (docs/adr/0022), par le port `ctx.client`.
 * Licensed under GPL-3.0
 */
import type { z } from 'zod';
import type { clientOperations } from '../../../shared/api/contractClient';
import { CommandError, type CommandContext } from './context';
import type { ClientConnection, ClientConnectionState } from '../../client/clientConnection';

type Ops = typeof clientOperations;
type Out<N extends keyof Ops> = z.output<Ops[N]['output']>;
type In<N extends keyof Ops> = z.output<Ops[N]['input']>;

function clientOf(ctx: CommandContext): ClientConnection {
  if (!ctx.client) throw new CommandError('unavailable', 'Poste client indisponible');
  return ctx.client;
}

export const clientHandlers = {
  listLanServers: (ctx: CommandContext): Promise<Out<'listLanServers'>> =>
    ctx.client?.discover() ?? Promise.resolve([]),
  getServerCertificate: (
    ctx: CommandContext,
    { url }: In<'getServerCertificate'>
  ): Promise<Out<'getServerCertificate'>> => clientOf(ctx).certificate(url),
  connectServer: (ctx: CommandContext, input: In<'connectServer'>): Promise<Out<'connectServer'>> =>
    clientOf(ctx).connect(input),
  disconnectServer: (ctx: CommandContext): Out<'disconnectServer'> => {
    const client = clientOf(ctx);
    client.disconnect();
    return client.state();
  },
  getClientConnection: (ctx: CommandContext): Out<'getClientConnection'> =>
    ctx.client?.state() ?? { status: 'disconnected' },
};

export const onClientConnection = (
  ctx: CommandContext,
  _input: Record<string, never>,
  emit: (state: ClientConnectionState) => void
): (() => void) => ctx.client?.onChange(emit) ?? (() => undefined);
