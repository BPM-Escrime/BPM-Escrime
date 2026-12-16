/**
 * Migration 61 (docs/adr/0084 §2, #2428) sur une base SQLite réelle (node:sqlite) : table
 * referee_assignments et ses contraintes, reprise des poules (état de session, puis base), des
 * matchs de poule (affectation propre seulement) et des matchs de tableau de l'état de session ;
 * JSON invalide ignoré, reprise rejouable.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { ALL_MIGRATIONS } from './migrations';
import { REFEREE_ASSIGNMENTS_SQL } from './refereeAssignmentsMigration';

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

const V61 = ALL_MIGRATIONS.find(m => m.version === 61)!;

interface Row {
  competition_id: string;
  target_kind: string;
  target_id: string;
  referee_id: string;
  role: string;
  strip: number;
  position: number;
}

describe.skipIf(!DatabaseSync)('migration 61 : arbitres avec leur rôle', () => {
  let db: SqliteDb;
  const run = (s: string) => db.exec(s);
  const exec = (sql: string, ...p: unknown[]) => db.prepare(sql).run(...p);
  const rows = (targetId: string) =>
    (
      db
        .prepare(
          'SELECT * FROM referee_assignments WHERE target_id = ? ORDER BY role, strip, position'
        )
        .all(targetId) as Row[]
    ).map(r => [r.referee_id, r.role, r.strip, r.position]);
  const count = () =>
    (db.prepare('SELECT COUNT(*) AS n FROM referee_assignments').all() as { n: number }[])[0].n;

  const competition = (id: string) =>
    exec(
      `INSERT INTO competitions (id, title, date, weapon, gender, category, created_at, updated_at)
       VALUES (?, ?, '2026-12-15', 'E', 'M', 'SENIOR', 'x', 'x')`,
      id,
      id
    );
  const referee = (id: string, competitionId = 'c1') =>
    exec(
      `INSERT INTO referees (id, competition_id, ref, name, created_at, updated_at)
       VALUES (?, ?, 1, ?, 'x', 'x')`,
      id,
      competitionId,
      id
    );
  const phase = (id: string, competitionId: string) =>
    exec(
      `INSERT INTO phases (id, competition_id, name, type, order_index, created_at, updated_at)
       VALUES (?, ?, 'Poules', 'pool', 1, 'x', 'x')`,
      id,
      competitionId
    );
  const pool = (id: string, phaseId: string, refereeId: string | null, refereeIds: string | null) =>
    exec(
      `INSERT INTO pools (id, phase_id, number, created_at, updated_at, referee_id, referee_ids)
       VALUES (?, ?, 1, 'x', 'x', ?, ?)`,
      id,
      phaseId,
      refereeId,
      refereeIds
    );
  const match = (id: string, poolId: string | null, refereeId: string | null, strip?: number) =>
    exec(
      `INSERT INTO matches (id, number, pool_id, max_score, referee_id, strip, created_at, updated_at)
       VALUES (?, 1, ?, 5, ?, ?, 'x', 'x')`,
      id,
      poolId,
      refereeId,
      strip ?? null
    );
  const session = (competitionId: string, state: unknown) =>
    exec(
      'INSERT INTO session_state (competition_id, state_json, updated_at) VALUES (?, ?, ?)',
      competitionId,
      typeof state === 'string' ? state : JSON.stringify(state),
      'x'
    );
  const r = (id: string) => ({ id, firstName: id, lastName: id });

  beforeEach(() => {
    db = new DatabaseSync!(':memory:');
    db.exec('PRAGMA foreign_keys = ON');
    for (const m of ALL_MIGRATIONS.filter(m => m.version < 61)) m.up({ run });
    competition('c1');
    for (const id of ['r1', 'r2', 'r3', 'r4']) referee(id);
  });

  it('cite l’ADR-0084 et le ticket', () => {
    expect(V61.description).toContain('docs/adr/0084');
    expect(V61.description).toContain('#2428');
  });

  it('poules de l’état de session : premier P, suivants A ; poule dédoublée : un P par piste', () => {
    session('c1', {
      pools: [
        {
          id: 'p1',
          referees: [r('r1'), r('r2'), r('r3')],
          matches: [{ id: 'm1', referee: r('r1') }, { id: 'm2', referee: r('r4') }, { id: 'm3' }],
        },
        {
          id: 'p2',
          strips: [5, 3],
          referees: [r('r2'), r('r3')],
          matches: [
            { id: 'm4', strip: 5, referee: r('r2') },
            { id: 'm5', strip: 3, referee: r('r3') },
            { id: 'm6', strip: 3, referee: r('r1') },
          ],
        },
      ],
      poolHistory: [[{ id: 'p0', referees: [r('r4')], matches: [] }]],
    });
    V61.up({ run });
    expect(rows('p1')).toEqual([
      ['r2', 'A', 0, 0],
      ['r3', 'A', 0, 1],
      ['r1', 'P', 0, 0],
    ]);
    expect(rows('p2')).toEqual([
      ['r2', 'P', 0, 0],
      ['r3', 'P', 1, 0],
    ]);
    expect(rows('p0')).toEqual([['r4', 'P', 0, 0]]);
    // Match de poule : ligne propre seulement s'il diffère du principal de sa piste
    expect(rows('m1')).toEqual([]);
    expect(rows('m2')).toEqual([['r4', 'P', 0, 0]]);
    expect(rows('m3')).toEqual([]);
    expect(rows('m4')).toEqual([]);
    expect(rows('m5')).toEqual([]);
    expect(rows('m6')).toEqual([['r1', 'P', 0, 0]]);
  });

  it('poules en base : referee_ids (JSON valide), sinon referee_id ; dédoublée par ses matchs', () => {
    phase('ph1', 'c1');
    pool('pa', 'ph1', 'r1', '["r1","r2","inconnu"]');
    pool('pb', 'ph1', 'r3', '{oops');
    pool('pc', 'ph1', 'r1', '["r1","r2"]');
    match('mc1', 'pc', 'r1', 4);
    match('mc2', 'pc', 'r2', 6);
    match('mc3', 'pc', 'r3', 6);
    // Principal de l'autre piste : affectation propre, gardée
    match('mc4', 'pc', 'r2', 4);
    match('ma1', 'pa', 'r1');
    match('ma2', 'pa', 'r4');
    V61.up({ run });
    expect(rows('pa')).toEqual([
      ['r2', 'A', 0, 0],
      ['r1', 'P', 0, 0],
    ]);
    expect(rows('pb')).toEqual([['r3', 'P', 0, 0]]);
    expect(rows('pc')).toEqual([
      ['r1', 'P', 0, 0],
      ['r2', 'P', 1, 0],
    ]);
    expect(rows('ma1')).toEqual([]);
    expect(rows('ma2')).toEqual([['r4', 'P', 0, 0]]);
    expect(rows('mc2')).toEqual([]);
    expect(rows('mc3')).toEqual([['r3', 'P', 0, 0]]);
    expect(rows('mc4')).toEqual([['r2', 'P', 0, 0]]);
    expect(db.prepare('SELECT DISTINCT competition_id FROM referee_assignments').all()).toEqual([
      { competition_id: 'c1' },
    ]);
  });

  it('matchs de tableau de l’état de session : principal en P, secondaires en A dans l’ordre', () => {
    session('c1', {
      tableauMatches: [
        { id: '8-0', referee: r('r1'), referees: [r('r1'), r('r3'), r('r2')] },
        { id: '8-1', referee: null, referees: [r('r4')] },
      ],
      consolationBrackets: [{ id: 'b', matches: [{ id: 'cons-4-0', referee: r('r2') }] }],
      plate: { matches: [{ id: 'plate-8-0', referee: r('r3') }] },
      groupTableaux: {
        G1: {
          tableauMatches: [{ id: 'G1:8-0', referee: r('r4'), referees: [r('r4'), r('r1')] }],
          plate: { matches: [{ id: 'G1:plate-4-0', referee: r('r1') }] },
        },
      },
    });
    match('c1-8-0', null, 'r4');
    match('c1-8-1', null, 'r2');
    match('c1-16-0', null, 'r3');
    V61.up({ run });
    // Colonne recopiée recalée sur le P de la table (NULL sinon) ; hors session : intacte
    const column = (id: string) =>
      (
        db.prepare('SELECT referee_id FROM matches WHERE id = ?').all(id) as {
          referee_id: string | null;
        }[]
      )[0].referee_id;
    expect(column('c1-8-0')).toBe('r1');
    expect(column('c1-8-1')).toBeNull();
    expect(column('c1-16-0')).toBe('r3');
    expect(rows('c1-8-0')).toEqual([
      ['r3', 'A', 0, 0],
      ['r2', 'A', 0, 1],
      ['r1', 'P', 0, 0],
    ]);
    expect(rows('c1-8-1')).toEqual([['r4', 'A', 0, 0]]);
    expect(rows('c1-cons-4-0')).toEqual([['r2', 'P', 0, 0]]);
    expect(rows('c1-plate-8-0')).toEqual([['r3', 'P', 0, 0]]);
    expect(rows('c1-G1:8-0')).toEqual([
      ['r1', 'A', 0, 0],
      ['r4', 'P', 0, 0],
    ]);
    expect(rows('c1-G1:plate-4-0')).toEqual([['r1', 'P', 0, 0]]);
  });

  it('tableaux arrêtés clos (stageHistory) : P et A repris ; identifiant partagé : tableau en cours, puis étape la plus récente', () => {
    session('c1', {
      // Tableau en cours : la case 16-0 existe aussi dans les deux étapes closes
      tableauMatches: [{ id: '16-0', referee: r('r4'), referees: [r('r4')] }],
      stageHistory: [
        { kind: 'pools', round: 1 },
        {
          kind: 'tableau',
          matches: [
            { id: '16-0', referee: r('r1'), referees: [r('r1'), r('r2')] },
            { id: '16-1', referee: r('r1'), referees: [r('r1'), r('r2'), r('r3')] },
            { id: '16-2', referee: r('r2'), referees: [r('r2')] },
          ],
        },
        {
          kind: 'tableau',
          matches: [
            { id: '16-0', referee: r('r3'), referees: [r('r3'), r('r1')] },
            { id: '16-1', referee: r('r2'), referees: [r('r2'), r('r4')] },
          ],
        },
      ],
    });
    match('c1-16-1', null, 'r3');
    match('c1-16-2', null, null);
    expect(() => V61.up({ run })).not.toThrow();
    // Tableau en cours d'abord
    expect(rows('c1-16-0')).toEqual([['r4', 'P', 0, 0]]);
    // Puis l'étape la plus récente, avec ses assistants dans l'ordre
    expect(rows('c1-16-1')).toEqual([
      ['r4', 'A', 0, 0],
      ['r2', 'P', 0, 0],
    ]);
    // Case de l'étape la plus ancienne seule : reprise
    expect(rows('c1-16-2')).toEqual([['r2', 'P', 0, 0]]);
    const column = (id: string) =>
      (
        db.prepare('SELECT referee_id FROM matches WHERE id = ?').all(id) as {
          referee_id: string | null;
        }[]
      )[0].referee_id;
    expect(column('c1-16-1')).toBe('r2');
    expect(column('c1-16-2')).toBe('r2');
  });

  it('JSON invalide, arbitre ou épreuve inconnus : ignorés ; reprise rejouable', () => {
    competition('c2');
    session('c2', '{pas du json');
    competition('c3');
    session('c3', { pools: 'x', tableauMatches: [{ id: 1 }, 'y'], groupTableaux: [] });
    session('c1', { pools: [{ id: 'p1', referees: ['r1', { id: 'fantome' }, 42] }] });
    session('absente', { pools: [{ id: 'p9', referees: [r('r1')] }] });
    V61.up({ run });
    expect(rows('p1')).toEqual([['r1', 'P', 0, 0]]);
    expect(rows('p9')).toEqual([]);
    const n = count();
    for (const sql of REFEREE_ASSIGNMENTS_SQL) run(sql);
    expect(count()).toBe(n);
  });

  it('contraintes : un rôle par arbitre, un P par piste, un V, rôle P / A / V', () => {
    V61.up({ run });
    const add = (target: string, ref: string, role: string, strip = 0) =>
      exec(
        `INSERT INTO referee_assignments
          (competition_id, target_kind, target_id, referee_id, role, strip, position)
         VALUES ('c1', 'match', ?, ?, ?, ?, 0)`,
        target,
        ref,
        role,
        strip
      );
    add('x', 'r1', 'P');
    expect(() => add('x', 'r1', 'A')).toThrow();
    expect(() => add('x', 'r2', 'P')).toThrow();
    add('x', 'r2', 'P', 1);
    add('x', 'r3', 'V');
    expect(() => add('x', 'r4', 'V')).toThrow();
    expect(() => add('y', 'r4', 'X')).toThrow();
    expect(() => add('y', 'inconnu', 'A')).toThrow();
    // Arbitre retiré de l'épreuve : ses affectations partent avec lui
    exec("DELETE FROM referees WHERE id = 'r3'");
    expect(rows('x').map(r => r[0])).toEqual(['r1', 'r2']);
  });
});
