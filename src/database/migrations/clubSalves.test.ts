/**
 * Migration 57 (docs/adr/0056) sur une base SQLite réelle (node:sqlite) : colonnes
 * club_bouts.salves_a / salves_b, combats existants gardés avec des salves nulles.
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

const V57 = ALL_MIGRATIONS.find(m => m.version === 57)!;

describe.skipIf(!DatabaseSync)('migration 57 : salves des combats du club', () => {
  let db: SqliteDb;
  const run = (s: string) => db.exec(s);
  const all = <T>(sql: string) => db.prepare(sql).all() as T[];

  beforeEach(() => {
    db = new DatabaseSync!(':memory:');
    run('PRAGMA foreign_keys = ON');
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 57)) m.up({ run });
  });

  it('base 56 : combat existant gardé, salves nulles, puis écrites', () => {
    db.prepare(
      `INSERT INTO club_bouts (id, session_id, date, member_a_id, member_b_id, score_a, score_b,
         status, created_at, updated_at) VALUES ('b1', 's1', '2026-12-01', 'a', 'b', 5, 3, 'finished', 'x', 'x')`
    ).run();
    V57.up({ run });
    expect(all('SELECT id, score_a, salves_a, salves_b FROM club_bouts')).toEqual([
      { id: 'b1', score_a: 5, salves_a: null, salves_b: null },
    ]);
    run(`UPDATE club_bouts SET salves_a = 4, salves_b = 0 WHERE id = 'b1'`);
    expect(all('SELECT salves_a, salves_b FROM club_bouts')).toEqual([
      { salves_a: 4, salves_b: 0 },
    ]);
  });

  it('rejouée sans erreur (colonnes déjà présentes)', () => {
    V57.up({ run });
    expect(() => V57.up({ run })).not.toThrow();
  });
});
