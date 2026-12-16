/**
 * Migration 63 (docs/adr/0086) sur une base SQLite réelle (node:sqlite) : `club_sessions.weapons`,
 * reprise de l'arme seule des séances existantes.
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

const V63 = ALL_MIGRATIONS.find(m => m.version === 63)!;

describe.skipIf(!DatabaseSync)('migration 63 : séances multi-armes', () => {
  let db: SqliteDb;
  const run = (s: string) => db.exec(s);
  const all = <T>(sql: string) => db.prepare(sql).all() as T[];

  beforeEach(() => {
    db = new DatabaseSync!(':memory:');
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 63)) m.up({ run });
  });

  it('séance existante : la liste reprend l’arme, sans arme reste vide', () => {
    for (const [id, weapon] of [
      ['s1', 'E'],
      ['s2', null],
      ['s3', 'A'],
    ] as const) {
      db.prepare(
        `INSERT INTO club_sessions (id, date, weapon, status, opened_at, created_at, updated_at)
         VALUES (?, '2026-12-01', ?, 'closed', 'x', 'x', 'x')`
      ).run(id, weapon);
    }
    V63.up({ run });
    expect(all('SELECT id, weapon, weapons FROM club_sessions ORDER BY id')).toEqual([
      { id: 's1', weapon: 'E', weapons: 'E' },
      { id: 's2', weapon: null, weapons: null },
      { id: 's3', weapon: 'A', weapons: 'A' },
    ]);
  });

  it('rejouable : colonne déjà présente, liste déjà écrite gardée', () => {
    V63.up({ run });
    db.prepare(
      `INSERT INTO club_sessions (id, date, weapon, weapons, status, opened_at, created_at, updated_at)
       VALUES ('s1', '2026-12-01', 'F', 'F,E', 'open', 'x', 'x', 'x')`
    ).run();
    V63.up({ run });
    expect(all('SELECT weapons FROM club_sessions')).toEqual([{ weapons: 'F,E' }]);
  });
});
