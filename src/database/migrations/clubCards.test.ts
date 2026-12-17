/**
 * Migration 64 (docs/adr/0094) sur une base SQLite réelle (node:sqlite) : colonnes
 * club_bouts.cards_a / cards_b, combats existants gardés avec des cartons nuls.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { ALL_MIGRATIONS } from './migrations';

let DatabaseSync: (new (path: string) => SqliteDb) | null = null;
try {
  DatabaseSync = require('node:sqlite').DatabaseSync;
} catch {
  DatabaseSync = null;
}

interface SqliteDb {
  exec(sql: string): void;
  prepare(sql: string): { all(...p: unknown[]): unknown[]; run(...p: unknown[]): unknown };
}

const V64 = ALL_MIGRATIONS.find(m => m.version === 64)!;

describe.skipIf(!DatabaseSync)('migration 64 : cartons des combats du club', () => {
  let db: SqliteDb;
  const run = (s: string) => db.exec(s);
  const all = <T>(sql: string) => db.prepare(sql).all() as T[];

  beforeEach(() => {
    db = new DatabaseSync!(':memory:');
    run('PRAGMA foreign_keys = ON');
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 64)) m.up({ run });
  });

  it('base 63 : combat existant gardé, cartons nuls, puis écrites', () => {
    db.prepare(
      `INSERT INTO club_bouts (id, session_id, date, member_a_id, member_b_id, score_a, score_b,
         status, created_at, updated_at) VALUES ('b1', 's1', '2026-12-01', 'a', 'b', 5, 3, 'finished', 'x', 'x')`
    ).run();
    V64.up({ run });
    expect(all('SELECT id, score_a, cards_a, cards_b FROM club_bouts')).toEqual([
      { id: 'b1', score_a: 5, cards_a: null, cards_b: null },
    ]);
    run(`UPDATE club_bouts SET cards_a = 'JR', cards_b = '' WHERE id = 'b1'`);
    expect(all('SELECT cards_a, cards_b FROM club_bouts')).toEqual([
      { cards_a: 'JR', cards_b: '' },
    ]);
  });

  it('rejouée sans erreur (colonnes déjà présentes)', () => {
    V64.up({ run });
    expect(() => V64.up({ run })).not.toThrow();
  });
});
