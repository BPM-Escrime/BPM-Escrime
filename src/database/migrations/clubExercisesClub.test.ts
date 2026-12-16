/**
 * Migration 62 (docs/adr/0085) sur une base SQLite réelle (node:sqlite) : les exercices, partagés
 * jusque-là, sont copiés pour chaque club ; le premier club garde les identifiants d'origine.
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

const V62 = ALL_MIGRATIONS.find(m => m.version === 62)!;

describe.skipIf(!DatabaseSync)('migration 62 : exercices propres au club', () => {
  let db: SqliteDb;
  const run = (s: string) => db.exec(s);
  const all = <T>(sql: string) => db.prepare(sql).all() as T[];

  const addClub = (id: string, createdAt: string) =>
    db
      .prepare(
        `INSERT INTO clubs (id, name, strip_count, created_at, updated_at) VALUES (?, ?, 1, ?, ?)`
      )
      .run(id, id, createdAt, createdAt);
  const addExercise = (id: string, title: string) =>
    db
      .prepare(
        `INSERT INTO club_exercises (id, title, category, minutes, weapons, created_at, updated_at)
         VALUES (?, ?, 'warmup', 10, '["E"]', 'x', 'x')`
      )
      .run(id, title);

  beforeEach(() => {
    db = new DatabaseSync!(':memory:');
    run('PRAGMA foreign_keys = ON');
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 62)) m.up({ run });
  });

  it('deux clubs : chacun reçoit tous les exercices, le premier garde les identifiants', () => {
    addClub('b-club', '2026-02-01');
    addClub('a-club', '2026-01-01');
    addExercise('e1', 'Footing');
    addExercise('e2', 'Fentes');
    V62.up({ run });
    const rows = all<{ id: string; title: string; club_id: string; weapons: string }>(
      'SELECT id, title, club_id, weapons FROM club_exercises ORDER BY club_id, title'
    );
    expect(rows).toHaveLength(4);
    expect(rows.filter(r => r.club_id === 'a-club').map(r => r.id)).toEqual(['e2', 'e1']);
    const copies = rows.filter(r => r.club_id === 'b-club');
    expect(copies.map(r => r.title)).toEqual(['Fentes', 'Footing']);
    expect(copies.every(r => r.id !== 'e1' && r.id !== 'e2' && r.weapons === '["E"]')).toBe(true);
    expect(new Set(rows.map(r => r.id)).size).toBe(4);
    expect(all('SELECT 1 FROM club_exercises WHERE club_id IS NULL')).toEqual([]);
  });

  it('index par club créé, migration rejouable', () => {
    V62.up({ run });
    V62.up({ run });
    expect(all<{ name: string }>('PRAGMA index_list(club_exercises)').map(i => i.name)).toContain(
      'idx_club_exercises_club'
    );
  });

  it('un seul club : exercices rattachés tels quels', () => {
    addClub('club-default', '2026-01-01');
    addExercise('e1', 'Footing');
    V62.up({ run });
    expect(all('SELECT id, club_id FROM club_exercises')).toEqual([
      { id: 'e1', club_id: 'club-default' },
    ]);
  });

  it('exercices sans aucun club : le club par défaut est créé et les reçoit', () => {
    addExercise('e1', 'Footing');
    V62.up({ run });
    expect(all('SELECT id, name FROM clubs')).toEqual([{ id: 'club-default', name: '' }]);
    expect(all('SELECT club_id FROM club_exercises')).toEqual([{ club_id: 'club-default' }]);
  });

  it('ni exercice ni club : rien n’est créé', () => {
    V62.up({ run });
    expect(all('SELECT 1 FROM clubs')).toEqual([]);
  });
});
