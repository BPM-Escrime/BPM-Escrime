/**
 * Migration 71 (docs/adr/0056) sur une base SQLite réelle (node:sqlite) : colonnes
 * matches.salves_a / salves_b, matchs existants gardés avec des salves nulles.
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

const V71 = ALL_MIGRATIONS.find(m => m.version === 71)!;

describe.skipIf(!DatabaseSync)('migration 71 : salves des matchs d’épreuve', () => {
  let db: SqliteDb;
  const run = (s: string) => db.exec(s);
  const all = <T>(sql: string) => db.prepare(sql).all() as T[];

  beforeEach(() => {
    db = new DatabaseSync!(':memory:');
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 71)) m.up({ run });
    run('PRAGMA foreign_keys = OFF');
  });

  it('base 70 : match existant gardé, salves nulles, puis écrites', () => {
    db.prepare(
      `INSERT INTO matches (id, number, max_score, created_at, updated_at)
       VALUES ('m1', 1, 5, 'x', 'x')`
    ).run();
    V71.up({ run });
    expect(all('SELECT id, max_score, salves_a, salves_b FROM matches')).toEqual([
      { id: 'm1', max_score: 5, salves_a: null, salves_b: null },
    ]);
    run(`UPDATE matches SET salves_a = 2, salves_b = 0 WHERE id = 'm1'`);
    expect(all('SELECT salves_a, salves_b FROM matches')).toEqual([{ salves_a: 2, salves_b: 0 }]);
  });

  it('rejouée sans erreur (colonnes déjà présentes)', () => {
    V71.up({ run });
    expect(() => V71.up({ run })).not.toThrow();
  });
});
