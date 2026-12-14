/**
 * Migration 60 (docs/adr/0078, #2702) sur une base SQLite réelle (node:sqlite) : tables
 * event_day_plan_versions et event_day_plan_pins, suppression en cascade avec la journée.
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

const V60 = ALL_MIGRATIONS.find(m => m.version === 60)!;

describe.skipIf(!DatabaseSync)('migration 60 : plan publié de la journée', () => {
  let db: SqliteDb;
  const run = (s: string) => db.exec(s);
  const count = (table: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).all()[0] as { n: number }).n;

  beforeEach(() => {
    db = new DatabaseSync!(':memory:');
    run('PRAGMA foreign_keys = ON');
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 60)) m.up({ run });
    // Base à la version 59, données comprises (ADR-0011) : deux journées déjà là
    run(`INSERT INTO event_days (id, name, date, created_at, updated_at)
         VALUES ('d1', 'Samedi', '2026-12-12', 'x', 'x'), ('d2', 'Dimanche', '2026-12-13', 'x', 'x')`);
    V60.up({ run });
    run(`INSERT INTO event_day_plan_versions (event_day_id, version, published_at, published_by, plan)
         VALUES ('d1', 1, 'x', 'DT', '{}'), ('d1', 2, 'x', NULL, '{}'), ('d2', 1, 'x', NULL, '{}')`);
    run(`INSERT INTO event_day_plan_pins (event_day_id, block_id, strips, start_at, updated_at)
         VALUES ('d1', 'c:pool:1', '[3]', 'x', 'x'), ('d2', 'c:pool:1', '[1]', 'x', 'x')`);
  });

  it('base à la version 59 : journées gardées, versions et blocs déplacés rattachés', () => {
    expect(db.prepare('SELECT id FROM event_days ORDER BY id').all()).toEqual([
      { id: 'd1' },
      { id: 'd2' },
    ]);
    expect(count('event_day_plan_versions')).toBe(3);
    expect(count('event_day_plan_pins')).toBe(2);
  });

  it('version unique par journée ; un bloc déplacé au plus une fois', () => {
    expect(() =>
      run(`INSERT INTO event_day_plan_versions (event_day_id, version, published_at, plan)
           VALUES ('d1', 2, 'x', '{}')`)
    ).toThrow();
    expect(() =>
      run(`INSERT INTO event_day_plan_pins (event_day_id, block_id, strips, start_at, updated_at)
           VALUES ('d1', 'c:pool:1', '[4]', 'x', 'x')`)
    ).toThrow();
  });

  it('idempotente : rejouée sans erreur ni perte', () => {
    V60.up({ run });
    expect(count('event_day_plan_versions')).toBe(3);
  });

  it('journée supprimée : ses versions et ses blocs déplacés partent, ceux des autres restent', () => {
    run(`DELETE FROM event_days WHERE id = 'd1'`);
    expect(count('event_day_plan_versions')).toBe(1);
    expect(count('event_day_plan_pins')).toBe(1);
  });
});
