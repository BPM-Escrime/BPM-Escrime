/**
 * BPM - Escrime - Comptes du multi-poste (#1982, docs/adr/0029, lot 3)
 * listStationAccounts, createStationAccount, updateStationAccount, deleteStationAccount :
 * fonction du poste (docs/adr/0022), par le port `ctx.station.accounts`. Pas de journal ; le mot
 * de passe n'est ni renvoyé ni logué.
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
) => z.output<Ops[N]['output']>;

function accountsOf(ctx: CommandContext) {
  const accounts = portOf(ctx).accounts;
  if (!accounts) throw new CommandError('unavailable', 'Comptes du poste indisponibles');
  return accounts;
}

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
  listStationAccounts,
  createStationAccount,
  updateStationAccount,
  deleteStationAccount,
};
