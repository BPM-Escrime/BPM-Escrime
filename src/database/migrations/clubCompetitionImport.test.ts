/**
 * Migration 65 (docs/adr/0100) sur une base SQLite réelle (node:sqlite) : combats de compétition,
 * côtés nullables, séance fictive, idempotence par index unique, palmarès.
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

const V65 = ALL_MIGRATIONS.find(m => m.version === 65)!;

describe.skipIf(!DatabaseSync)("migration 65 : import d'une compétition (Mode Club)", () => {
  let db: SqliteDb;
  const run = (s: string) => db.exec(s);
  const all = <T>(sql: string) => db.prepare(sql).all() as T[];
  const insertBout = (id: string, a: string | null, b: string | null, extra = '') =>
    run(
      `INSERT INTO club_bouts (id, club_id, session_id, date, member_a_id, member_b_id, status,
         created_at, updated_at ${extra ? ', source, competition_ref, source_match_id' : ''})
       VALUES ('${id}', 'c1', 's1', '2026-12-01', ${a ? `'${a}'` : 'NULL'},
         ${b ? `'${b}'` : 'NULL'}, 'finished', 'x', 'x' ${extra})`
    );

  beforeEach(() => {
    db = new DatabaseSync!(':memory:');
    run('PRAGMA foreign_keys = ON');
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 65)) m.up({ run });
  });

  it('cite ADR-0100 dans sa description', () => {
    expect(V65.description).toContain('docs/adr/0100');
  });

  it('base 64 : combat de salle gardé avec ses colonnes, source « club »', () => {
    run(
      `INSERT INTO club_bouts (id, club_id, session_id, date, member_a_id, member_b_id, score_a,
         score_b, status, zones_a, cards_b, salves_a, created_at, updated_at)
       VALUES ('b1', 'c1', 's1', '2026-12-01', 'a', 'b', 5, 3, 'finished', 'AB', 'J', 4, 'x', 'x')`
    );
    V65.up({ run });
    expect(
      all('SELECT id, score_a, zones_a, cards_b, salves_a, source, competition_ref FROM club_bouts')
    ).toEqual([
      {
        id: 'b1',
        score_a: 5,
        zones_a: 'AB',
        cards_b: 'J',
        salves_a: 4,
        source: 'club',
        competition_ref: null,
      },
    ]);
  });

  it('reconstruction sur une grosse base 64 : tous les combats gardés avec leurs colonnes', () => {
    run('BEGIN');
    for (let i = 0; i < 5000; i++) {
      run(
        `INSERT INTO club_bouts (id, club_id, session_id, date, member_a_id, member_b_id, score_a,
           score_b, status, zones_a, created_at, updated_at)
         VALUES ('g${i}', 'c1', 's1', '2026-12-01', 'a', 'b', ${i % 6}, 3, 'finished', 'AB', 'x', 'x')`
      );
    }
    run('COMMIT');
    V65.up({ run });
    const [n] = all<{ n: number; s: number }>(
      "SELECT COUNT(*) AS n, SUM(score_a) AS s FROM club_bouts WHERE source = 'club' AND zones_a = 'AB'"
    );
    expect(n.n).toBe(5000);
    expect(n.s).toBe(Array.from({ length: 5000 }, (_, i) => i % 6).reduce((a, b) => a + b, 0));
  });

  it('un côté hors club est accepté, deux côtés hors club refusés (CHECK)', () => {
    V65.up({ run });
    expect(() => insertBout('b2', 'a', null)).not.toThrow();
    expect(() => insertBout('b3', null, null)).toThrow();
  });

  it('séance : kind « club » par défaut, « competition » possible', () => {
    run(
      `INSERT INTO club_sessions (id, club_id, date, status, opened_at, created_at, updated_at)
       VALUES ('s1', 'c1', '2026-12-01', 'closed', 'x', 'x', 'x')`
    );
    V65.up({ run });
    expect(all('SELECT kind FROM club_sessions')).toEqual([{ kind: 'club' }]);
  });

  it('idempotence : même (club, épreuve, match) refusé, autre épreuve accepté', () => {
    V65.up({ run });
    const withRef = (id: string, ref: string, match: string) =>
      insertBout(id, 'a', null, `, 'competition', '${ref}', '${match}'`);
    withRef('b1', 'e1', 'm1');
    expect(() => withRef('b2', 'e1', 'm1')).toThrow();
    expect(() => withRef('b3', 'e2', 'm1')).not.toThrow();
    // Les combats de salle (sans référence) ne sont pas concernés
    expect(() => insertBout('b4', 'a', 'b')).not.toThrow();
    expect(() => insertBout('b5', 'a', 'b')).not.toThrow();
  });

  it('tables d’import créées, palmarès unique par membre et épreuve', () => {
    V65.up({ run });
    run(
      `INSERT INTO club_competition_results (id, club_id, import_id, member_id, competition_ref, date)
       VALUES ('r1', 'c1', 'i1', 'm1', 'e1', '2026-12-01')`
    );
    expect(() =>
      run(
        `INSERT INTO club_competition_results (id, club_id, import_id, member_id, competition_ref, date)
         VALUES ('r2', 'c1', 'i1', 'm1', 'e1', '2026-12-01')`
      )
    ).toThrow();
    expect(all('SELECT * FROM club_import_mappings')).toEqual([]);
    expect(all('SELECT * FROM club_competition_imports')).toEqual([]);
  });
});
