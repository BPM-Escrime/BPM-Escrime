/**
 * Codes courts des matchs de tableau lus par le moteur (#2476) : MCP `list_matches`, tablettes,
 * écrans. Huit tireurs, une poule, tableau tiré : Q1…Q4, D1, D2, F.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import type { CommandContext } from './context';
import { listMatches } from './sport';
import { tableauMatchCodes } from './matchCodes';
import { invoke } from '../api/engine';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let ctx: CommandContext;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
});
afterEach(() => db.close());

const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<unknown>;

async function bracketReady() {
  const weapon = Weapon.EPEE;
  const comp = db.createCompetition({
    title: 'Codes',
    date: new Date('2026-12-06'),
    weapon,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: buildDefaultCompetitionSettings({ weapon, category: Category.SENIOR }) as never,
  });
  for (let i = 0; i < 8; i++)
    db.addFencer(comp.id, {
      lastName: `NOM${i}`,
      firstName: `P${i}`,
      gender: Gender.MALE,
      club: 'Paris',
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  await call('generatePools', { competitionId: comp.id, poolCount: 1 });
  for (const [i, m] of listMatches(ctx, comp.id, { state: 'ready' }).entries())
    await call('recordScore', {
      competitionId: comp.id,
      matchId: m.matchId,
      scoreA: 5,
      scoreB: i % 4,
    });
  await call('generateTableau', { competitionId: comp.id });
  return comp;
}

d('codes courts du tableau (#2476)', () => {
  it('list_matches : chaque match de tableau porte son code, les poules aucun', async () => {
    const comp = await bracketReady();
    const items = listMatches(ctx, comp.id);
    const bracket = items.filter(m => m.kind === 'bracket').map(m => m.code);
    expect(bracket).toEqual(expect.arrayContaining(['Q1', 'Q2', 'Q3', 'Q4', 'D1', 'D2', 'F']));
    expect(items.filter(m => m.kind === 'pool').every(m => m.code === undefined)).toBe(true);
  });

  it('stables après un résultat', async () => {
    const comp = await bracketReady();
    const before = tableauMatchCodes(ctx, comp, (db.getSessionState(comp.id) ?? {}) as never);
    const q1 = listMatches(ctx, comp.id).find(m => m.code === 'Q1')!;
    await call('recordScore', {
      competitionId: comp.id,
      matchId: q1.matchId,
      scoreA: 15,
      scoreB: 3,
    });
    const after = tableauMatchCodes(ctx, comp, (db.getSessionState(comp.id) ?? {}) as never);
    expect([...after]).toEqual([...before]);
  });
});
