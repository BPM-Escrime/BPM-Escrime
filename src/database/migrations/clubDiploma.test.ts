/**
 * Migration 66 (docs/adr/0103) sur une base SQLite réelle (node:sqlite) : colonne
 * club_coaches.diploma, fiches existantes gardées sans diplôme.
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

describe.skipIf(!DatabaseSync)('migration 66 : diplôme du maître d’armes', () => {
  it('ajoute la colonne et garde les fiches', () => {
    const db = new DatabaseSync!(':memory:');
    const run = (s: string) => db.exec(s);
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 66)) m.up({ run });
    run(
      `INSERT INTO club_coaches (id, club_id, first_name, created_at, updated_at) VALUES ('c1', 'k1', 'Ana', 'x', 'x')`
    );
    ALL_MIGRATIONS.find(m => m.version === 66)!.up({ run });
    expect(db.prepare('SELECT first_name, diploma FROM club_coaches').all()).toEqual([
      { first_name: 'Ana', diploma: null },
    ]);
  });
});
