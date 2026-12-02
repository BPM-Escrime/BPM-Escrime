/**
 * BPM - Escrime - Mode Client-Serveur (#1982, docs/adr/0029)
 * getStationServerStatus, updateStationServerSettings (port `ctx.station.server`) ;
 * listStationAccounts, createStationAccount, updateStationAccount, deleteStationAccount (port
 * `ctx.station.accounts`) : fonctions du poste (docs/adr/0022). Pas de journal ; le mot de passe
 * n'est ni renvoyé ni logué.
 * Licensed under GPL-3.0
 */
import type { z } from 'zod';
import type { stationAccountOperations } from '../../../shared/api/contractStationAccounts';
import { CommandError, type CommandContext } from './context';
import { portOf } from './stationSupport';

type Ops = typeof stationAccountOperations;
type Handler<N extends keyof Ops> = (
  ctx: CommandContext,
  input: z.output<Ops[N]['input']>
) => z.output<Ops[N]['output']> | Promise<z.output<Ops[N]['output']>>;

function accountsOf(ctx: CommandContext) {
  const accounts = portOf(ctx).accounts;
  if (!accounts) throw new CommandError('unavailable', 'Comptes du poste indisponibles');
  return accounts;
}

function serverOf(ctx: CommandContext) {
  const server = portOf(ctx).server;
  if (!server) throw new CommandError('unavailable', 'Mode Client-Serveur indisponible');
  return server;
}

const getStationServerStatus: Handler<'getStationServerStatus'> = ctx => serverOf(ctx).status();

const updateStationServerSettings: Handler<'updateStationServerSettings'> = (ctx, patch) =>
  serverOf(ctx).update(patch);

const listStationAccounts: Handler<'listStationAccounts'> = ctx => ({
  accounts: accountsOf(ctx).list(),
});

const createStationAccount: Handler<'createStationAccount'> = (ctx, input) =>
  accountsOf(ctx).create(input);

const updateStationAccount: Handler<'updateStationAccount'> = (ctx, { accountId, ...patch }) =>
  accountsOf(ctx).update(accountId, patch);

const deleteStationAccount: Handler<'deleteStationAccount'> = (ctx, { accountId }) => {
  accountsOf(ctx).remove(accountId);
  return { deleted: true };
};

export const stationAccountHandlers = {
  getStationServerStatus,
  updateStationServerSettings,
  listStationAccounts,
  createStationAccount,
  updateStationAccount,
  deleteStationAccount,
};
