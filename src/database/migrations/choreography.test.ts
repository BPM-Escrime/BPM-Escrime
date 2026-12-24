/**
 * Migration 68 (docs/adr/0027 § 3) sur une base SQLite réelle (node:sqlite) partie de la
 * version 67, données comprises : table créée, données existantes intactes.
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

const V68 = ALL_MIGRATIONS.find(m => m.version === 68)!;

describe.skipIf(!DatabaseSync)('migration 68 : bibliothèque de chorégraphies', () => {
  it('part de la version 67 : données gardées, table et index créés', () => {
    const db = new DatabaseSync!(':memory:');
    const run = (s: string) => db.exec(s);
    const all = (sql: string) => db.prepare(sql).all();
    run('PRAGMA foreign_keys = ON');
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 68)) m.up({ run });
    run(`INSERT INTO clubs (id, name, strip_count, created_at, updated_at)
         VALUES ('club1', 'Cercle', 1, 'x', 'x')`);
    expect(all("SELECT name FROM sqlite_master WHERE name = 'choreographies'")).toEqual([]);

    V68.up({ run });

    expect(V68.description).toContain('docs/adr/0027');
    expect(all('SELECT id, name FROM clubs')).toEqual([{ id: 'club1', name: 'Cercle' }]);
    expect(all("SELECT name FROM pragma_table_info('choreographies')")).toEqual(
      [
        'id',
        'club_id',
        'title',
        'discipline',
        'document',
        'revision',
        'created_at',
        'updated_at',
      ].map(name => ({ name }))
    );
    expect(
      all("SELECT name FROM sqlite_master WHERE name = 'idx_choreographies_club'")
    ).toHaveLength(1);
  });
});
