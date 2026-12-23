/**
 * Restauration depuis une copie en clair (docs/adr/0106 § 2, 3 et 5) : contenu de la copie,
 * `app_settings` en cours conservés, refus sans toucher à la base.
 */
import Database from 'better-sqlite3-multiple-ciphers';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { isEncryptedDatabaseFile } from './encryption';
import { DatabaseManager } from './index';
import { ALL_MIGRATIONS } from './migrations/migrations';
import { RestoreCopyError } from './restoreCopy';

const dirs: string[] = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-restore-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const KEY = Buffer.alloc(32, 7);
const MAX = Math.max(...ALL_MIGRATIONS.map(m => m.version));

async function open(dir: string, key: Buffer | null = KEY) {
  const db = new DatabaseManager(path.join(dir, 'bellepoule.db'));
  await db.open(undefined, { encryptionKey: key });
  return db;
}
const setting = (db: DatabaseManager, key: string, value: string) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (db as any).db
    .prepare('INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)')
    .run(key, value, '2026-12-23T00:00:00.000Z');
const settingsOf = (db: DatabaseManager) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Object.fromEntries(
    (
      (db as any).db.prepare('SELECT key, value FROM app_settings').all() as {
        key: string;
        value: string;
      }[]
    ).map(r => [r.key, r.value])
  );
const venues = (db: DatabaseManager) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ((db as any).db.prepare('SELECT COUNT(*) AS n FROM venues').get() as { n: number }).n;

describe('replaceWithPlainCopy', () => {
  it('rend le contenu de la copie, garde les réglages en cours, rechiffre à la réouverture', async () => {
    const dir = tmp();
    const db = await open(dir);
    setting(db, 'language', 'fr');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any).db.exec(
      "INSERT INTO venues (id, name, created_at, updated_at) VALUES ('v1','Salle A','x','x')"
    );
    const copy = path.join(dir, 'copie.bpm');
    await db.exportToFile(copy);
    // Après la copie : réglage changé, salle ajoutée
    setting(db, 'language', 'en');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any).db.exec(
      "INSERT INTO venues (id, name, created_at, updated_at) VALUES ('v2','Salle B','x','x')"
    );
    expect(venues(db)).toBe(2);

    db.replaceWithPlainCopy(copy);
    expect(fs.existsSync(path.join(dir, 'bellepoule.db.restore.tmp'))).toBe(false);

    const again = await open(dir);
    expect(venues(again)).toBe(1); // données : état de la copie
    expect(settingsOf(again).language).toBe('en'); // réglages : valeurs en cours
    // Fichier rechiffré : illisible sans la clé
    again.close();
    expect(() =>
      new Database(path.join(dir, 'bellepoule.db')).prepare('SELECT 1 FROM venues').get()
    ).toThrow();
    // la copie fournie n'est pas modifiée
    const plain = new Database(copy, { readonly: true });
    expect(
      plain.prepare("SELECT value FROM app_settings WHERE key='language'").get()
    ).toMatchObject({ value: 'fr' });
    plain.close();
  });

  it('copie d’une version plus ancienne du schéma : acceptée (les migrations s’appliquent au démarrage)', async () => {
    const dir = tmp();
    const db = await open(dir);
    const copy = path.join(dir, 'ancienne.bpm');
    await db.exportToFile(copy);
    const c = new Database(copy);
    c.prepare('DELETE FROM schema_migrations WHERE version = ?').run(MAX);
    c.close();
    expect(() => db.replaceWithPlainCopy(copy)).not.toThrow();
    // Le fichier remplacé est déjà chiffré (jamais en clair sur le disque) ...
    expect(isEncryptedDatabaseFile(path.join(dir, 'bellepoule.db'))).toBe(true);
    // ... et à la réouverture les migrations habituelles ramènent le schéma à la version du moteur
    const again = await open(dir);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const top = (
      (again as any).db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get() as {
        v: number;
      }
    ).v;
    expect(top).toBe(MAX);
    again.close();
  });

  it('copie plus récente que le moteur : refus, base ouverte et intacte', async () => {
    const dir = tmp();
    const db = await open(dir);
    const copy = path.join(dir, 'copie.bpm');
    await db.exportToFile(copy);
    const c = new Database(copy);
    c.prepare(
      'INSERT INTO schema_migrations (version, description, applied_at) VALUES (?, ?, ?)'
    ).run(MAX + 1, 'futur', 'x');
    c.close();
    expect(() => db.replaceWithPlainCopy(copy)).toThrowError(RestoreCopyError);
    try {
      db.replaceWithPlainCopy(copy);
    } catch (e) {
      expect((e as RestoreCopyError).reason).toBe('newer');
    }
    expect(venues(db)).toBe(0); // toujours ouverte
    expect(fs.existsSync(path.join(dir, 'bellepoule.db.restore.tmp'))).toBe(false);
    db.close();
  });

  it('copie illisible ou sans réglages : refus, base intacte', async () => {
    const dir = tmp();
    const db = await open(dir);
    const garbage = path.join(dir, 'x.bpm');
    fs.writeFileSync(garbage, 'pas une base');
    expect(() => db.replaceWithPlainCopy(garbage)).toThrowError(RestoreCopyError);
    const bare = path.join(dir, 'bare.bpm');
    const b = new Database(bare);
    b.exec('CREATE TABLE schema_migrations (version INTEGER, description TEXT, applied_at TEXT)');
    b.close();
    expect(() => db.replaceWithPlainCopy(bare)).toThrowError(/réglages/);
    expect(venues(db)).toBe(0);
    db.close();
  });
});
