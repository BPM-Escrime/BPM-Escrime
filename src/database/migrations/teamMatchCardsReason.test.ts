/**
 * Migration 58 (docs/adr/0028 § 9, amendement #2184) sur une base SQLite réelle (node:sqlite),
 * clés étrangères actives : team_match_cards.reason nullable (carton E à type choisi, sans
 * motif) ; cartons E et P déjà en base recopiés dans leur ordre, motifs gardés tels quels ;
 * team_id toujours nullable, clés étrangères et cascade conservées, index recréé.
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

const V58 = ALL_MIGRATIONS.find(m => m.version === 58)!;

describe.skipIf(!DatabaseSync)('migration 58 : team_match_cards.reason nullable', () => {
  let db: SqliteDb;
  const run = (s: string) => db.exec(s);
  const all = <T>(sql: string, ...p: unknown[]) => db.prepare(sql).all(...p) as T[];
  const card = (
    id: string,
    teamId: string | null,
    type: string,
    reason: string | null,
    at: string,
    matchId = 'm1'
  ) =>
    db
      .prepare(
        `INSERT INTO team_match_cards (id, match_id, team_id, type, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(id, matchId, teamId, type, reason, at);

  const seed = () => {
    run(`INSERT INTO competitions (id, title, date, weapon, gender, category, created_at, updated_at)
         VALUES ('c1', 'c1', '2026-01-10', 'L', 'M', 'SENIOR', 'x', 'x')`);
    for (const t of ['tA', 'tB'])
      run(`INSERT INTO teams (id, competition_id, name, club, created_at, updated_at)
           VALUES ('${t}', 'c1', '${t}', '', 'x', 'x')`);
    run(`INSERT INTO team_matches (id, competition_id, team_a_id, team_b_id, created_at, updated_at)
         VALUES ('m1', 'c1', 'tA', 'tB', 'x', 'x')`);
  };

  beforeEach(() => {
    db = new DatabaseSync!(':memory:');
    run('PRAGMA foreign_keys = ON');
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 58)) m.up({ run });
  });

  it('description : cite l’ADR-0028 (ADR-0011)', () => {
    expect(V58.description).toContain('docs/adr/0028');
  });

  it('avant : reason NOT NULL refuse le carton E sans motif', () => {
    seed();
    expect(() => card('e1', 'tA', 'red', null, '2026-01-10T10:00:00.000Z')).toThrow();
  });

  it('cartons E et P recopiés dans leur ordre, motifs gardés ; motif null accepté ensuite', () => {
    seed();
    // Même milliseconde : l'ordre d'insertion (rowid) départage
    card('e2', 'tB', 'yellow', 'late_designation', '2026-01-10T10:00:00.000Z');
    card('e1', 'tA', 'white', 'late_designation', '2026-01-10T10:00:00.000Z');
    card('p1', null, 'p_yellow', 'passivity', '2026-01-10T10:00:01.000Z');
    V58.up({ run });

    expect(
      all('SELECT id, team_id, type, reason FROM team_match_cards ORDER BY created_at, rowid')
    ).toEqual([
      { id: 'e2', team_id: 'tB', type: 'yellow', reason: 'late_designation' },
      { id: 'e1', team_id: 'tA', type: 'white', reason: 'late_designation' },
      { id: 'p1', team_id: null, type: 'p_yellow', reason: 'passivity' },
    ]);
    card('e3', 'tA', 'red', null, '2026-01-10T10:02:00.000Z');
    expect(all('SELECT id FROM team_match_cards WHERE reason IS NULL')).toEqual([{ id: 'e3' }]);
    const cols = all<{ name: string; notnull: number }>(
      'SELECT name, "notnull" FROM pragma_table_info(\'team_match_cards\')'
    );
    expect(cols.find(c => c.name === 'reason')?.notnull).toBe(0);
    expect(cols.find(c => c.name === 'team_id')?.notnull).toBe(0);
    expect(
      all(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_team_match_cards_match'"
      )
    ).toHaveLength(1);
  });

  it('clés étrangères conservées : équipe inconnue refusée, cascade sur la rencontre', () => {
    seed();
    V58.up({ run });
    expect(() => card('x', 'inconnue', 'red', null, '2026-01-10T10:00:00.000Z')).toThrow();
    expect(() => card('y', 'tA', 'red', null, '2026-01-10T10:00:00.000Z', 'absente')).toThrow();
    card('e1', 'tA', 'black', null, '2026-01-10T10:00:00.000Z');
    card('p1', null, 'p_red', 'passivity', '2026-01-10T10:00:01.000Z');
    run(`DELETE FROM team_matches WHERE id = 'm1'`);
    expect(all('SELECT id FROM team_match_cards')).toEqual([]);
  });

  it('base vierge : la migration s’applique sur une table vide', () => {
    V58.up({ run });
    expect(all('SELECT * FROM team_match_cards')).toEqual([]);
    seed();
    card('e1', 'tA', 'white', null, '2026-01-10T10:00:00.000Z');
    expect(all('SELECT id FROM team_match_cards')).toHaveLength(1);
  });
});
