// @vitest-environment node
/**
 * Archive d'un événement (#2707, docs/adr/0116) : journées choisies, épreuves, arbitres, salles ;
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
});
