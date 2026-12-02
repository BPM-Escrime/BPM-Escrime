/**
 * Migration 56 (docs/adr/0055) sur une base SQLite réelle (node:sqlite) : colonnes
 * club_bouts.corps_a / corps_b, combats existants gardés avec des zones nulles.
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

const V56 = ALL_MIGRATIONS.find(m => m.version === 56)!;

describe.skipIf(!DatabaseSync)('migration 56 : zones du corps des combats du club', () => {
  let db: SqliteDb;
  const run = (s: string) => db.exec(s);
  const all = <T>(sql: string) => db.prepare(sql).all() as T[];

  beforeEach(() => {
    db = new DatabaseSync!(':memory:');
    run('PRAGMA foreign_keys = ON');
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 56)) m.up({ run });
  });

  it('base 55 : combat existant gardé, zones du corps nulles, puis écrites', () => {
    db.prepare(
      `INSERT INTO club_bouts (id, session_id, date, member_a_id, member_b_id, score_a, score_b,
         status, created_at, updated_at) VALUES ('b1', 's1', '2026-12-01', 'a', 'b', 5, 3, 'finished', 'x', 'x')`
    ).run();
    V56.up({ run });
    expect(all('SELECT id, score_a, corps_a, corps_b FROM club_bouts')).toEqual([
      { id: 'b1', score_a: 5, corps_a: null, corps_b: null },
    ]);
    run(`UPDATE club_bouts SET corps_a = 'BJ', corps_b = 'T' WHERE id = 'b1'`);
    expect(all('SELECT corps_a, corps_b FROM club_bouts')).toEqual([
      { corps_a: 'BJ', corps_b: 'T' },
    ]);
  });

  it('rejouée sans erreur (colonnes déjà présentes)', () => {
    V56.up({ run });
    expect(() => V56.up({ run })).not.toThrow();
  });
});
