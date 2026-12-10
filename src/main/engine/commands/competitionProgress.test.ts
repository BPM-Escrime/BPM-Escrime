/**
 * Avancement des épreuves pour la carte d'accueil (#2533, docs/adr/0062) : requête du contrat
 * listCompetitionProgress sur une base SQLite réelle. Épreuve jamais ouverte. Le cas avec poules est couvert par le domaine (competitionProgress.test.ts).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import type { CommandContext } from './context';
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

const list = () => invoke(ctx, 'listCompetitionProgress' as never, {} as never) as Promise<any[]>;

d('listCompetitionProgress', () => {
  it('base vide : aucune ligne', async () => {
    expect(await list()).toEqual([]);
  });

  it('épreuve jamais ouverte : non commencée, sans compte', async () => {
    const comp = db.createCompetition({
      title: 'Test',
      date: new Date('2026-12-10'),
      weapon: Weapon.EPEE,
      gender: Gender.MALE,
      category: Category.SENIOR,
      settings: buildDefaultCompetitionSettings({
        weapon: Weapon.EPEE,
        category: Category.SENIOR,
      }) as never,
    });
    const rows = await list();
    expect(rows).toEqual([
      {
        competitionId: comp.id,
        phase: { kind: 'not_started' },
        matchesEntered: null,
        matchesTotal: null,
      },
    ]);
  });
});
