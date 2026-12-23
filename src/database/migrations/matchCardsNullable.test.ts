/**
 * Migration 67 (docs/adr/0104) sur une base SQLite réelle (node:sqlite), clés étrangères actives :
 * match_cards.reason et card_group nullables, lignes existantes recopiées telles quelles,
 * index conservés, clé étrangère retirée.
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

const V67 = ALL_MIGRATIONS.find(m => m.version === 67)!;

describe.skipIf(!DatabaseSync)('migration 67 : match_cards sans motif ni groupe', () => {
  let db: SqliteDb;
  const run = (s: string) => db.exec(s);
  const all = <T>(sql: string) => db.prepare(sql).all() as T[];
  const card = (id: string, reason: string | null, group: number | null) =>
    db
      .prepare(
        `INSERT INTO match_cards (id, match_id, fencer_id, card_type, reason, card_group, timestamp)
         VALUES (?, 'm1', 'f1', 'yellow', ?, ?, '2026-01-10T10:00:00.000Z')`
      )
      .run(id, reason, group);

  beforeEach(() => {
    db = new DatabaseSync!(':memory:');
    run('PRAGMA foreign_keys = ON');
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 67)) m.up({ run });
    run(`INSERT INTO matches (id, number, max_score, status, created_at, updated_at)
         VALUES ('m1', 1, 5, 'finished', 'x', 'x')`);
    card('c2', 'unknown', 1);
    card('c1', 'R1', 2);
  });

  it('description : cite l’ADR-0104 (ADR-0011)', () => {
    expect(V67.description).toContain('docs/adr/0104');
  });

  it('avant : refus ; après : lignes gardées dans l’ordre, motif et groupe nuls acceptés', () => {
    expect(() => card('c3', null, null)).toThrow();
    V67.up({ run });
    card('c3', null, null);
    expect(all('SELECT id, reason, card_group FROM match_cards ORDER BY rowid')).toEqual([
      { id: 'c2', reason: 'unknown', card_group: 1 },
      { id: 'c1', reason: 'R1', card_group: 2 },
      { id: 'c3', reason: null, card_group: null },
    ]);
  });

  it('index conservés ; plus de clé étrangère : carton d’un match hors base (ADR-0104)', () => {
    V67.up({ run });
    expect(
      all("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_cards_%'")
    ).toHaveLength(2);
    expect(all('PRAGMA foreign_key_list(match_cards)')).toEqual([]);
  });
});
