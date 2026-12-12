/**
 * Migration 59 (docs/adr/0068, #2700) sur une base SQLite réelle (node:sqlite) : table
 * event_day_unavailability, suppression en cascade avec la journée et l'arbitre de journée.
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

const V59 = ALL_MIGRATIONS.find(m => m.version === 59)!;

describe.skipIf(!DatabaseSync)('migration 59 : indisponibilités datées de la journée', () => {
  let db: SqliteDb;
  const run = (s: string) => db.exec(s);
  const count = () =>
    (db.prepare('SELECT COUNT(*) AS n FROM event_day_unavailability').all()[0] as { n: number }).n;

  beforeEach(() => {
    db = new DatabaseSync!(':memory:');
    run('PRAGMA foreign_keys = ON');
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 59)) m.up({ run });
    // Base à la version 58, données comprises (ADR-0011) : journée et arbitre déjà là
    run(`INSERT INTO event_days (id, name, date, created_at, updated_at)
         VALUES ('d1', 'Samedi', '2026-12-12', 'x', 'x')`);
    run(`INSERT INTO event_day_referees (id, event_day_id, first_name, last_name, created_at, updated_at)
         VALUES ('r1', 'd1', 'A', 'B', 'x', 'x')`);
    V59.up({ run });
    run(`INSERT INTO event_day_unavailability
           (id, event_day_id, resource, day_referee_id, strip, start_at, end_at, reason, created_at, updated_at)
         VALUES ('w1', 'd1', 'referee', 'r1', NULL, NULL, '2026-12-12T11:00:00.000Z', 'arrival', 'x', 'x'),
                ('w2', 'd1', 'strip', NULL, 3, '2026-12-12T14:00:00.000Z', NULL, 'ceremony', 'x', 'x')`);
  });

  it('base à la version 58 : journée et arbitre gardés, fenêtres rattachées', () => {
    expect(db.prepare('SELECT id FROM event_days').all()).toEqual([{ id: 'd1' }]);
    expect(db.prepare('SELECT id, event_day_id FROM event_day_referees').all()).toEqual([
      { id: 'r1', event_day_id: 'd1' },
    ]);
    expect(count()).toBe(2);
  });

  it('idempotente : rejouée sans erreur ni perte', () => {
    V59.up({ run });
    expect(count()).toBe(2);
  });

  it('arbitre de journée supprimé : ses fenêtres partent, celles des pistes restent', () => {
    run(`DELETE FROM event_day_referees WHERE id = 'r1'`);
    expect(count()).toBe(1);
  });

  it('journée supprimée : toutes ses fenêtres partent', () => {
    run(`DELETE FROM event_day_referees WHERE event_day_id = 'd1'`);
    run(`DELETE FROM event_days WHERE id = 'd1'`);
    expect(count()).toBe(0);
  });
});
