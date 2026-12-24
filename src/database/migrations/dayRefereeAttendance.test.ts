/**
 * Migration 70 (docs/adr/0112 §1) sur une base SQLite réelle (node:sqlite) partie de la version
 * 68, données comprises : arbitre de journée intact, colonnes nouvelles à NULL.
 */
import { describe, expect, it } from 'vitest';
import { ALL_MIGRATIONS } from './migrations';

let DatabaseSync: (new (path: string) => SqliteDb) | null = null;
try {
  DatabaseSync = require('node:sqlite').DatabaseSync;
} catch {
  DatabaseSync = null;
}

interface SqliteDb {
  exec(sql: string): void;
  prepare(sql: string): { all(...p: unknown[]): unknown[] };
}

const V70 = ALL_MIGRATIONS.find(m => m.version === 70)!;

describe.skipIf(!DatabaseSync)('migration 70 : arbitres de la journée', () => {
  it('part de la version 69 : arbitre gardé, pointage et épreuves à NULL', () => {
    const db = new DatabaseSync!(':memory:');
    const run = (s: string) => db.exec(s);
    const all = (sql: string) => db.prepare(sql).all();
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 70)) m.up({ run });
    run(`INSERT INTO event_days (id, name, date, strip_count, created_at, updated_at)
         VALUES ('d1', 'Samedi', '2026-12-12', 4, 'x', 'x')`);
    run(`INSERT INTO event_day_referees (id, event_day_id, first_name, last_name, created_at, updated_at)
         VALUES ('r1', 'd1', 'Ana', 'Roux', 'x', 'x')`);

    V70.up({ run });

    expect(V70.description).toContain('docs/adr/0112');
    expect(
      all('SELECT first_name, last_name, present, competition_ids FROM event_day_referees')
    ).toEqual([{ first_name: 'Ana', last_name: 'Roux', present: null, competition_ids: null }]);
  });
});
