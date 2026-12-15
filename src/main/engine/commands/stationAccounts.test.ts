/**
 * Comptes du multi-poste par le moteur (docs/adr/0029, docs/adr/0022) : port
 * `ctx.station.accounts`, sorties sans mot de passe, refus « unavailable » sans port, aucun
 * événement au journal.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import { createStationAccounts } from '../../stationAccounts';
import { invoke } from '../api/engine';
import type { CommandContext, StationPort } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const PASSWORD = 'mot-de-passe-1';

let db: DatabaseManager;
let dir: string;
let ctx: CommandContext;
let competitionId: string;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  competitionId = db.createCompetition({
    title: 'Salle',
    date: new Date('2026-12-06'),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: buildDefaultCompetitionSettings({
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
    }) as never,
  }).id;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-accounts-'));
  ctx = {
    db,
    station: { accounts: createStationAccounts(() => dir) } as unknown as StationPort,
  };
});

afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const run = (c: CommandContext, op: string, input: Record<string, unknown>) =>
  invoke(c, op as never, input as never) as Promise<any>;

d('comptes du multi-poste par le moteur (docs/adr/0029)', () => {
  it('créer, lister, modifier, supprimer : jamais le mot de passe, rien au journal', async () => {
    const created = await run(ctx, 'createStationAccount', {
      login: 'assistant-1',
      password: PASSWORD,
      competitionIds: [competitionId],
    });
    expect(created).toMatchObject({ login: 'assistant-1', role: 'assistant' });
    expect(JSON.stringify(created)).not.toMatch(/scrypt|mot-de-passe/);

    const updated = await run(ctx, 'updateStationAccount', {
      accountId: created.id,
      competitionIds: [],
    });
    expect(updated.competitionIds).toEqual([]);
    const { accounts } = await run(ctx, 'listStationAccounts', {});
    expect(accounts).toEqual([updated]);
    expect(JSON.stringify(accounts)).not.toContain('scrypt');

    expect(await run(ctx, 'deleteStationAccount', { accountId: created.id })).toEqual({
      deleted: true,
    });
    expect((await run(ctx, 'listStationAccounts', {})).accounts).toEqual([]);
    expect(db.eventLog.getSince(competitionId)).toEqual([]);
  });

  it('refus du moteur : login_taken, weak_password, account_not_found, rôle hors contrat', async () => {
    await run(ctx, 'createStationAccount', { login: 'a1', password: PASSWORD });
    await expect(
      run(ctx, 'createStationAccount', { login: 'A1', password: PASSWORD })
    ).rejects.toMatchObject({ code: 'login_taken' });
    await expect(
      run(ctx, 'createStationAccount', { login: 'b1', password: 'court' })
    ).rejects.toMatchObject({ code: 'weak_password' });
    await expect(run(ctx, 'deleteStationAccount', { accountId: 'absent' })).rejects.toMatchObject({
      code: 'account_not_found',
    });
    await expect(
      run(ctx, 'createStationAccount', { login: 'c1', password: PASSWORD, role: 'inconnu' })
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('sans port du poste (MCP, tests) : unavailable', async () => {
    await expect(run({ db }, 'listStationAccounts', {})).rejects.toMatchObject({
      code: 'unavailable',
    });
    await expect(
      run({ db, station: {} as StationPort }, 'createStationAccount', {
        login: 'a1',
        password: PASSWORD,
      })
    ).rejects.toMatchObject({ code: 'unavailable' });
  });
});

d('mode Client-Serveur par le moteur (docs/adr/0029)', () => {
  const status = { enabled: false, port: 8065, useHttps: true, running: false };
  const server = {
    status: vi.fn(() => status),
    update: vi.fn(async (patch: object) => ({ ...status, ...patch, running: true })),
  };
  const withServer = (): CommandContext => ({
    db,
    station: { server } as unknown as StationPort,
  });

  it('rôles, attributions et refus : rien au journal de l’épreuve (ADR-0054 § 7)', async () => {
    const role = await run(ctx, 'createRole', { name: 'Pointeur', permissions: ['checkin:write'] });
    const a = await run(ctx, 'createStationAccount', {
      login: 'Aa',
      password: PASSWORD,
      roleIds: ['assistant', role.id],
    });
    await run(ctx, 'grantStationAccount', {
      accountId: a.id,
      permission: 'pools:draw',
      scope: { type: 'competition', id: competitionId },
    });
    await run(ctx, 'revokeStationAccount', {
      accountId: a.id,
      permission: 'checkin:write',
      scope: { type: 'station' },
    });
    await expect(
      run(ctx, 'grantStationAccount', {
        accountId: a.id,
        permission: 'station:admin',
        scope: { type: 'station' },
      })
    ).rejects.toMatchObject({ code: 'permission_denied' });
    await run(ctx, 'deleteStationAccount', { accountId: a.id });
    await run(ctx, 'deleteRole', { roleId: role.id });
    expect(db.eventLog.getSince(competitionId)).toEqual([]);
  });

  it('état et réglages par le port `ctx.station.server`, rien au journal', async () => {
    expect(await run(withServer(), 'getStationServerStatus', {})).toEqual(status);
    expect(
      await run(withServer(), 'updateStationServerSettings', { enabled: true, port: 9000 })
    ).toMatchObject({ enabled: true, port: 9000, running: true });
    expect(server.update).toHaveBeenCalledWith({ enabled: true, port: 9000 });
    expect(db.eventLog.getSince(competitionId)).toEqual([]);
  });

  it('entrée hors contrat refusée ; sans port du poste : unavailable', async () => {
    for (const input of [{ port: 80 }, { port: 70_000 }, { host: '0.0.0.0' }]) {
      await expect(run(withServer(), 'updateStationServerSettings', input)).rejects.toMatchObject({
        code: 'invalid_input',
      });
    }
    await expect(run({ db }, 'getStationServerStatus', {})).rejects.toMatchObject({
      code: 'unavailable',
    });
    await expect(
      run({ db, station: {} as StationPort }, 'updateStationServerSettings', { enabled: true })
    ).rejects.toMatchObject({ code: 'unavailable' });
  });
});
