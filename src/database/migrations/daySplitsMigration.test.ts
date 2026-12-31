/**
 * Migration 72 (docs/adr/0119 §2) sur une base SQLite réelle (node:sqlite) partie de la version
 * 71, données comprises : épreuve et première journée intactes, table nouvelle vide.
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

const V72 = ALL_MIGRATIONS.find(m => m.version === 72)!;

describe.skipIf(!DatabaseSync)('migration 72 : épreuve sur plusieurs journées', () => {
  it('part de la version 71 : épreuve et première journée gardées, table vide', () => {
    const db = new DatabaseSync!(':memory:');
    const run = (s: string) => db.exec(s);
    const all = (sql: string) => db.prepare(sql).all();
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 72)) m.up({ run });
    run(`INSERT INTO event_days (id, name, date, strip_count, created_at, updated_at)
         VALUES ('d1', 'Samedi', '2026-12-12', 4, 'x', 'x')`);
    run(`INSERT INTO competitions (id, title, date, weapon, gender, category, event_day_id, created_at, updated_at)
         VALUES ('c1', 'Épée', '2026-12-12', 'E', 'M', 'SENIOR', 'd1', 'x', 'x')`);

    V72.up({ run });

    expect(V72.description).toContain('docs/adr/0119');
    expect(all('SELECT id, event_day_id FROM competitions')).toEqual([
      { id: 'c1', event_day_id: 'd1' },
    ]);
    expect(all('SELECT * FROM competition_day_splits')).toEqual([]);
  });
});
