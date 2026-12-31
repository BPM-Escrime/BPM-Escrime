/**
 * Migration 73 (docs/adr/0125 § 4) sur une base SQLite réelle (node:sqlite) partie de la
 * version 72 : table créée, vide (jamais d'officiel en base), données existantes intactes.
 */
import { describe, expect, it } from 'vitest';
import { ALL_MIGRATIONS } from './migrations';
import { hasNodeSqlite, NodeSqliteDatabase } from '../testing/nodeSqliteDatabase';

const V73 = ALL_MIGRATIONS.find(m => m.version === 73)!;

describe.skipIf(!hasNodeSqlite)('migration 73 : règlements artistiques du poste', () => {
  it('part de la version 72 : colonnes de l’ADR, table vide, chorégraphies gardées', () => {
    const db = new NodeSqliteDatabase(':memory:');
    const run = (s: string) => db.exec(s);
    const all = (sql: string) => db.prepare(sql).all();
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 73)) m.up({ run });
    run(`INSERT INTO choreographies (id, title, discipline, document, created_at, updated_at)
         VALUES ('h1', 'Duel', 'artistic', '{}', 'x', 'x')`);

    V73.up({ run });

    expect(V73.description).toContain('docs/adr/0125');
    expect(
      all(`SELECT name, type, "notnull" AS required, pk FROM pragma_table_info('rules_profiles')`)
    ).toEqual([
      { name: 'id', type: 'TEXT', required: 0, pk: 1 },
      { name: 'name', type: 'TEXT', required: 1, pk: 0 },
      { name: 'document', type: 'TEXT', required: 1, pk: 0 },
      { name: 'revision', type: 'INTEGER', required: 1, pk: 0 },
      { name: 'created_at', type: 'TEXT', required: 1, pk: 0 },
      { name: 'updated_at', type: 'TEXT', required: 1, pk: 0 },
    ]);
    expect(all('SELECT id FROM rules_profiles')).toEqual([]);
    expect(all('SELECT id FROM choreographies')).toEqual([{ id: 'h1' }]);
  });
});
