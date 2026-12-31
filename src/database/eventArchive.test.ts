// @vitest-environment node
/**
 * Archive d'un événement (#2707, docs/adr/0117) : journées choisies, épreuves, arbitres, salles ;
 * à l'ouverture, ce que le poste a en propre reste.
 */
import { afterAll, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DatabaseManager } from './index';

type Raw = {
  prepare: (sql: string) => { all: (...a: unknown[]) => any[]; run: (...a: unknown[]) => void };
};
const raw = (db: DatabaseManager) => (db as unknown as { db: Raw }).db;
const all = (db: DatabaseManager, sql: string) => raw(db).prepare(sql).all();
const run = (db: DatabaseManager, sql: string, ...a: unknown[]) =>
  raw(db)
    .prepare(sql)
    .run(...a);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-event-'));
const opened: DatabaseManager[] = [];
let n = 0;
async function newDb(): Promise<DatabaseManager> {
  const db = new DatabaseManager(path.join(dir, `poste-${n++}.db`));
  await db.open();
  opened.push(db);
  return db;
}
afterAll(() => {
  for (const db of opened) db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const competition = (db: DatabaseManager, title: string) =>
  db.createCompetition({ title } as never) as unknown as { id: string };
const day = (db: DatabaseManager, name: string, competitions: string[]) => {
  const d = db.eventDays.createDay({ name, date: '2026-12-12', stripCount: 2 });
  for (const id of competitions)
    run(db, 'UPDATE competitions SET event_day_id = ? WHERE id = ?', d.id, id);
  return d;
};
const venue = (db: DatabaseManager, id: string, name: string, isDefault: number) =>
  run(
    db,
    `INSERT INTO venues (id, name, is_default, created_at, updated_at) VALUES (?, ?, ?, 'x', 'x')`,
    id,
    name,
    isDefault
  );
const titles = (db: DatabaseManager) =>
  all(db, 'SELECT title FROM competitions ORDER BY title').map(r => r.title);
const names = (db: DatabaseManager, table: string) =>
  all(db, `SELECT name FROM ${table} ORDER BY name`).map(r => r.name);

/** Poste d'origine : deux journées, une salle utilisée, une autre non */
async function source() {
  const db = await newDb();
  const [a, b, other] = ['Épée', 'Fleuret', 'Hors'].map(t => competition(db, t));
  const sat = day(db, 'Samedi', [a.id, b.id]);
  day(db, 'Autre', [other.id]);
  venue(db, 'v1', 'Gymnase', 1);
  venue(db, 'v2', 'Annexe', 0);
  run(db, 'UPDATE event_days SET venue_id = ? WHERE id = ?', 'v1', sat.id);
  run(db, 'UPDATE event_days SET venue_id = ? WHERE name = ?', 'v2', 'Autre');
  db.eventDays.createReferee(sat.id, { firstName: 'Ana', lastName: 'A', license: 'L1' });
  db.saveSessionState(a.id, { currentPhase: 1 } as never);
  run(
    db,
    `INSERT INTO app_settings (key, value, updated_at) VALUES ('secret', '"mot-de-passe"', 'x')`
  );
  const file = path.join(dir, `event-${n++}.bpm`);
  await db.exportEventDaysToFile([sat.id], file);
  return { db, file, sat, a, b };
}

describe('archive d’un événement', () => {
  it('contient les journées choisies, leurs épreuves et leur salle, sans le reste du poste', async () => {
    const { file } = await source();
    const post = await newDb();
    await post.mergeFromFile(file);
    expect(titles(post)).toEqual(['Fleuret', 'Épée'].sort());
    expect(names(post, 'event_days')).toEqual(['Samedi']);
    expect(names(post, 'venues')).toEqual(['Gymnase']);
    expect(all(post, 'SELECT * FROM event_day_referees')).toHaveLength(1);
    expect(all(post, "SELECT * FROM app_settings WHERE key = 'secret'")).toEqual([]);
    expect(fs.readFileSync(file).includes('mot-de-passe')).toBe(false);
  });

  it('salle déjà présente gardée ; salle ajoutée sans seconde salle par défaut', async () => {
    const { file } = await source();
    const same = await newDb();
    venue(same, 'v1', 'Salle du poste', 1);
    await same.mergeFromFile(file);
    expect(names(same, 'venues')).toEqual(['Salle du poste']);

    const other = await newDb();
    venue(other, 'v9', 'Halle', 1);
    await other.mergeFromFile(file);
    expect(all(other, 'SELECT id, is_default FROM venues ORDER BY id')).toEqual([
      { id: 'v1', is_default: 0 },
      { id: 'v9', is_default: 1 },
    ]);
  });

  it('épreuve et arbitres du poste absents du fichier gardés ; même licence : celui du fichier', async () => {
    const { db: origin, file, sat } = await source();
    const post = await newDb();
    await post.mergeFromFile(file);
    const local = competition(post, 'Locale');
    run(post, 'UPDATE competitions SET event_day_id = ? WHERE id = ?', sat.id, local.id);
    const extra = post.eventDays.createReferee(sat.id, { firstName: 'Bob', lastName: 'B' });
    const fileRef = origin.eventDays.listReferees(sat.id)[0];
    // Le poste a sa propre fiche du même licencié
    run(post, 'DELETE FROM event_day_referees WHERE id = ?', fileRef.id);
    const twin = post.eventDays.createReferee(sat.id, {
      firstName: 'Ana',
      lastName: 'Bis',
      license: 'L1',
    });
    const ref = post.createReferee(local.id, { name: 'Ana Bis' }) as unknown as { id: string };
    run(post, 'UPDATE referees SET day_referee_id = ? WHERE id = ?', twin.id, ref.id);

    await post.mergeFromFile(file);
    expect(titles(post)).toContain('Locale');
    expect(all(post, `SELECT event_day_id FROM competitions WHERE title = 'Locale'`)).toEqual([
      { event_day_id: sat.id },
    ]);
    const kept = post.eventDays.listReferees(sat.id).map(r => r.id);
    expect(kept.sort()).toEqual([extra.id, fileRef.id].sort());
    expect(all(post, `SELECT day_referee_id FROM referees WHERE id = '${ref.id}'`)).toEqual([
      { day_referee_id: fileRef.id },
    ]);
  });

  it('contenu des épreuves, plan, indisponibilités, règles de pistes et appareils', async () => {
    const { db: origin, sat, a } = await source();
    const fencer = origin.addFencer(a.id, { firstName: 'F', lastName: 'G' } as never) as {
      id: string;
    };
    const phase = origin.createPhase(a.id, 'POOL', 1, 'Poules') as unknown as { id: string };
    const pool = origin.createPool(phase.id, 1) as unknown as { id: string };
    origin.addFencerToPool(pool.id, fencer.id, 0);
    origin.savePoolSignature(pool.id, fencer.id, 'sig');
    run(
      origin,
      `INSERT INTO venue_strips (venue_id, number, label, device_config) VALUES ('v1', 1, 'P1', '{"ip":"10.0.0.1"}')`
    );
    origin.eventDays.createReferee(sat.id, { firstName: 'Cid', lastName: 'C' });
    const ref = origin.eventDays.listReferees(sat.id)[0];
    origin.dayUnavailability.add(
      sat.id,
      {
        resource: 'referee',
        dayRefereeId: ref.id,
        start: null,
        end: null,
        reason: 'other',
      } as never,
      'x'
    );
    run(origin, `INSERT INTO event_day_strip_rules VALUES (?, 1, 'finals')`, sat.id);
    const now = 'x';
    for (const table of ['event_day_plan_versions', 'event_day_plan_pins']) {
      const cols = all(origin, `PRAGMA table_info(${table})`);
      const value = (c: { name: string; type: string }) =>
        c.name === 'event_day_id' ? sat.id : /INT|REAL/.test(c.type) ? 1 : now;
      run(
        origin,
        `INSERT INTO ${table} (${cols.map(c => c.name).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        ...cols.map(value)
      );
    }
    origin.eventLog.append(a.id, [{ type: 'CompetitionCreated', payload: {} } as never], {
      author: 'test',
      source: 'ipc',
    } as never);
    const file = path.join(dir, `event-${n++}.bpm`);
    await origin.exportEventDaysToFile([sat.id], file);

    const post = await newDb();
    await post.mergeFromFile(file);
    expect(all(post, 'SELECT * FROM event_day_plan_versions')).toHaveLength(1);
    expect(all(post, 'SELECT * FROM event_day_plan_pins')).toHaveLength(1);
    expect(all(post, `SELECT * FROM competition_events WHERE author = 'test'`)).toHaveLength(1);
    expect(all(post, 'SELECT signature_data FROM pool_signatures')).toHaveLength(1);
    expect(all(post, 'SELECT * FROM pool_fencers')).toHaveLength(1);
    expect(all(post, 'SELECT * FROM event_day_unavailability')).toHaveLength(1);
    expect(all(post, 'SELECT rule FROM event_day_strip_rules')).toEqual([{ rule: 'finals' }]);
    expect(all(post, 'SELECT label, device_config FROM venue_strips')).toEqual([
      { label: 'P1', device_config: '{"ip":"10.0.0.1"}' },
    ]);
  });

  it('journée remplacée ; pistes et appareils de la salle du poste gardés', async () => {
    const { file, sat } = await source();
    const post = await newDb();
    venue(post, 'v1', 'Salle du poste', 1);
    run(post, `INSERT INTO venue_strips (venue_id, number, label) VALUES ('v1', 7, 'Locale')`);
    await post.mergeFromFile(file);
    run(post, `UPDATE event_days SET name = 'Modifiée' WHERE id = ?`, sat.id);
    run(post, `INSERT INTO event_day_strip_rules VALUES (?, 2, 'finals')`, sat.id);
    await post.mergeFromFile(file);
    expect(names(post, 'event_days')).toEqual(['Samedi']);
    expect(all(post, 'SELECT * FROM event_day_strip_rules')).toEqual([]);
    expect(all(post, 'SELECT number, label FROM venue_strips')).toEqual([
      { number: 7, label: 'Locale' },
    ]);
  });

  it('arbitre du poste gardé : ses indisponibilités aussi', async () => {
    const { file, sat } = await source();
    const post = await newDb();
    await post.mergeFromFile(file);
    const extra = post.eventDays.createReferee(sat.id, { firstName: 'Bob', lastName: 'B' });
    post.dayUnavailability.add(
      sat.id,
      {
        resource: 'referee',
        dayRefereeId: extra.id,
        start: null,
        end: null,
        reason: 'other',
      } as never,
      'x'
    );
    await post.mergeFromFile(file);
    expect(all(post, 'SELECT day_referee_id FROM event_day_unavailability')).toEqual([
      { day_referee_id: extra.id },
    ]);
  });

  it('chorégraphies hors du fichier ; journée sans salle : la salle par défaut la suit', async () => {
    const { db: origin, sat } = await source();
    run(
      origin,
      `INSERT INTO choreographies (id, title, discipline, document, created_at, updated_at)
       VALUES ('h1', 'Duel', 'classic', '{}', 'x', 'x')`
    );
    run(origin, 'UPDATE event_days SET venue_id = NULL WHERE id = ?', sat.id);
    const file = path.join(dir, `event-${n++}.bpm`);
    await origin.exportEventDaysToFile([sat.id], file);
    const post = await newDb();
    venue(post, 'v9', 'Halle', 1);
    await post.mergeFromFile(file);
    expect(all(post, 'SELECT * FROM choreographies')).toEqual([]);
    expect(all(post, 'SELECT venue_id FROM event_days')).toEqual([{ venue_id: 'v1' }]);
  });

  it('pointage des arbitres de journée repris tel quel', async () => {
    const { db: origin, sat } = await source();
    run(origin, 'UPDATE event_day_referees SET present = 1, competition_ids = ?', '["c1"]');
    const file = path.join(dir, `event-${n++}.bpm`);
    await origin.exportEventDaysToFile([sat.id], file);
    const post = await newDb();
    await post.mergeFromFile(file);
    expect(all(post, 'SELECT present, competition_ids FROM event_day_referees')).toEqual([
      { present: 1, competition_ids: '["c1"]' },
    ]);
  });

  it('une transaction : une ouverture qui échoue ne laisse rien', async () => {
    const { file } = await source();
    const post = await newDb();
    // Une table copiée en cours de route refuse : rien de ce qui précède ne doit rester
    run(
      post,
      `CREATE TRIGGER refuse BEFORE INSERT ON session_state BEGIN SELECT RAISE(ABORT, 'x'); END`
    );
    await expect(post.mergeFromFile(file)).rejects.toThrow();
    expect(titles(post)).toEqual([]);
    expect(names(post, 'event_days')).toEqual([]);
    expect(names(post, 'venues')).toEqual([]);
  });

  it('épreuve répartie (ADR-0119 §8) : toutes ses journées partent avec l’une d’elles', async () => {
    const { db: origin, sat, a } = await source();
    const sun = origin.eventDays.createDay({ name: 'Dimanche', date: '2026-12-13' });
    origin.daySplits.set(a.id, [{ eventDayId: sun.id, fromRound: 'T16', scratchAt: null }]);
    // Arbitres, plan publié et salle de la journée ajoutée
    venue(origin, 'v3', 'Dojo', 0);
    run(origin, 'UPDATE event_days SET venue_id = ? WHERE id = ?', 'v3', sun.id);
    origin.eventDays.createReferee(sun.id, { firstName: 'Dom', lastName: 'D' });
    origin.dayPlans.addVersion({
      dayId: sun.id,
      version: 1,
      publishedAt: 'x',
      publishedBy: 'DT',
      blocks: [],
      events: [],
    });
    for (const requested of [sat.id, sun.id]) {
      const file = path.join(dir, `event-${n++}.bpm`);
      await origin.exportEventDaysToFile([requested], file);
      const post = await newDb();
      await post.mergeFromFile(file);
      expect(names(post, 'event_days')).toEqual(['Dimanche', 'Samedi']);
      expect(titles(post)).toContain('Épée');
      expect(names(post, 'venues')).toContain('Dojo');
      expect(post.eventDays.listReferees(sun.id).map(r => r.lastName)).toEqual(['D']);
      expect(post.dayPlans.getVersion(sun.id)).not.toBeNull();
      expect(post.daySplits.list(a.id)).toEqual([
        { eventDayId: sun.id, fromRound: 'T16', scratchAt: null },
      ]);
    }
  });

  it('répartition d’une épreuve du poste absente du fichier : gardée (ADR-0117 §4)', async () => {
    const { file, sat } = await source();
    const post = await newDb();
    await post.mergeFromFile(file);
    const local = competition(post, 'Locale');
    run(post, 'UPDATE competitions SET event_day_id = ? WHERE id = ?', sat.id, local.id);
    const sun = post.eventDays.createDay({ name: 'Dimanche', date: '2026-12-13' });
    const splits = [{ eventDayId: sun.id, fromRound: 'T16', scratchAt: null }];
    post.daySplits.set(local.id, splits);
    await post.mergeFromFile(file);
    expect(post.daySplits.list(local.id)).toEqual(splits);
  });
});
