/**
 * Historique d'un tireur : un bye de tableau (un seul tireur renseigné) n'est
 * ni une victoire ni une défaite, il ne doit pas apparaître (fantôme « Défaite »).
 * SQLite réel (node:sqlite en mémoire).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { FencerRepo } from './fencerRepo';
import type { SqlExecutor } from './sqlExecutor';
import { ALL_MIGRATIONS } from '../migrations/migrations';

let DatabaseSync: (new (path: string) => SqliteDb) | null = null;
try {
  DatabaseSync = require('node:sqlite').DatabaseSync;
} catch {
  DatabaseSync = null;
}

interface SqliteStmt {
  run(...p: unknown[]): unknown;
  get(...p: unknown[]): unknown;
  all(...p: unknown[]): unknown[];
}
interface SqliteDb {
  exec(sql: string): void;
  prepare(sql: string): SqliteStmt;
}

function makeSql(db: SqliteDb): SqlExecutor {
  return {
    db: db as unknown as SqlExecutor['db'],
    run: (sql, params = []) => db.prepare(sql).run(...params) as never,
    queryOne: <T>(sql: string, params: unknown[] = []) =>
      (db.prepare(sql).get(...params) as T | undefined) ?? null,
    queryAll: <T>(sql: string, params: unknown[] = []) => db.prepare(sql).all(...params) as T[],
    transaction: fn => fn(),
  };
}

const NOW = '2026-12-01T08:00:00.000Z';

describe.skipIf(!DatabaseSync)('FencerRepo.getFencerHistory : bye de tableau', () => {
  let sql: SqlExecutor;
  let repo: FencerRepo;

  const insertMatch = (
    id: string,
    a: string,
    b: string | null,
    scoreA: string | null,
    scoreB: string | null
  ) =>
    sql.run(
      `INSERT INTO matches (id, number, fencer_a_id, fencer_b_id, score_a, score_b, max_score,
         status, round, created_at, updated_at)
       VALUES (?, 1, ?, ?, ?, ?, 15, 'finished', 64, ?, ?)`,
      [id, a, b, scoreA, scoreB, NOW, NOW]
    );

  beforeEach(() => {
    const db = new DatabaseSync!(':memory:');
    for (const m of ALL_MIGRATIONS) m.up({ run: (s: string) => db.exec(s) });
    sql = makeSql(db);
    repo = new FencerRepo(sql);
  });

  it('exclut le bye (fencer_b absent) de l’historique', () => {
    insertMatch('m1', 'fa', 'fb', '{"value":15,"isVictory":true}', '{"value":4,"isVictory":false}');
    insertMatch('bye', 'fa', null, null, null);

    const history = repo.getFencerHistory('fa').matches;
    expect(history.map(m => m.matchId)).toEqual(['m1']);
  });

  it('garde les matchs réels où le tireur est absent côté A', () => {
    insertMatch('m2', 'fx', 'fa', '{"value":3,"isVictory":false}', '{"value":15,"isVictory":true}');
    expect(repo.getFencerHistory('fa').matches.map(m => m.matchId)).toEqual(['m2']);
  });
});
