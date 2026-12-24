import { it, expect, describe } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DatabaseManager } from './index';

// Module natif : recompilé pour Electron en CI (postinstall) → test ignoré si non chargeable
const nativeOk = (() => {
  try {
    const D = require('better-sqlite3-multiple-ciphers');
    new D(':memory:').close();
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!nativeOk)('DatabaseManager chiffré (#1882)', () => {
  it('migration en clair puis ouverture chiffrée avec migrations', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-int-'));
    const file = path.join(dir, 'bellepoule.db');
    const SECRET = 'NOM-SECRET-XYZ';
    const plain = new DatabaseManager(file);
    await plain.open();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (plain as any).db
      .prepare(
        "INSERT INTO competitions (id, title, date, weapon, gender, category, created_at, updated_at) VALUES ('c1', ?, '2026-01-01', 'E', 'MALE', 'SENIOR', '2026-01-01', '2026-01-01')"
      )
      .run(SECRET);
    plain.close();
    expect(fs.readFileSync(file).includes(SECRET)).toBe(true);

    const key = Buffer.alloc(32, 4);
    const enc = new DatabaseManager(file);
    await enc.open(file, { encryptionKey: key });
    expect(enc.isEncrypted()).toBe(true);
    expect(enc.getAllCompetitions().map(c => c.title)).toContain(SECRET);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (enc as any).db
      .prepare(
        "INSERT INTO competitions (id, title, date, weapon, gender, category, created_at, updated_at) VALUES ('c2', 'AUTRE', '2026-01-02', 'E', 'MALE', 'SENIOR', '2026-01-02', '2026-01-02')"
      )
      .run();
    enc.saveSync();
    enc.close();
    expect(fs.readFileSync(file).includes(SECRET)).toBe(false);
    expect(fs.readdirSync(dir).sort()).toEqual(['bellepoule.db']);

    const bad = new DatabaseManager(file);
    await expect(bad.open(file, { encryptionKey: Buffer.alloc(32, 5) })).rejects.toThrow(
      /déchiffrer/
    );
    const nokey = new DatabaseManager(file);
    await expect(nokey.open(file)).rejects.toThrow(/clé/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('export / sauvegarde auto depuis une base chiffrée : copie en clair lisible', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-exp-'));
    const file = path.join(dir, 'bellepoule.db');
    const db = new DatabaseManager(file);
    await db.open(file, { encryptionKey: Buffer.alloc(32, 7) });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const insert = (db as any).db.prepare(
      "INSERT INTO competitions (id, title, date, weapon, gender, category, created_at, updated_at) VALUES (?, ?, '2026-01-01', 'E', 'MALE', 'SENIOR', '2026-01-01', '2026-01-01')"
    );
    insert.run('c1', 'GARDEE');
    insert.run('c2', 'AUTRE');

    const full = path.join(dir, 'full.bpm');
    fs.writeFileSync(full, 'ancien contenu');
    await db.exportToFile(full);
    const one = path.join(dir, 'one.bpm');
    await db.exportCompetitionToFile('c1', one);
    db.close();

    const D = require('better-sqlite3-multiple-ciphers');
    for (const [f, titles] of [
      [full, ['AUTRE', 'GARDEE']],
      [one, ['GARDEE']],
    ] as const) {
      expect(fs.readFileSync(f).subarray(0, 15).toString()).toBe('SQLite format 3');
      const copy = new D(f);
      const rows = copy.prepare('SELECT title FROM competitions ORDER BY title').all();
      expect(rows.map((r: { title: string }) => r.title)).toEqual(titles);
      copy.close();
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('fusion d’un .bpm en clair dans une base chiffrée (ouverture d’une sauvegarde)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-merge-'));
    const src = new DatabaseManager(path.join(dir, 'src.db'));
    await src.open();
    const c = src.createCompetition({ title: 'SAUVEE' } as never);
    const bpm = path.join(dir, 'c.bpm');
    await src.exportCompetitionToFile(c.id, bpm);
    src.close();

    const file = path.join(dir, 'bellepoule.db');
    const db = new DatabaseManager(file);
    await db.open(file, { encryptionKey: Buffer.alloc(32, 9) });
    expect(await db.mergeFromFile(bpm)).toEqual([c.id]);
    expect(db.getAllCompetitions().map(x => x.title)).toContain('SAUVEE');
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("archive d'une épreuve : ni réglages ni Mode Club ; ouverture : réglages du poste gardés, club fusionné (ADR-0108)", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-0108-'));
    const NOM_CLUB = 'MEMBRE-CLUB-SECRET';
    const src = new DatabaseManager(path.join(dir, 'src.db'));
    await src.open();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const sraw = (src as any).db;
    const c = src.createCompetition({ title: 'EPREUVE' } as never);
    sraw
      .prepare(
        "INSERT INTO app_settings (key, value, updated_at) VALUES ('language', '\"de\"', 't')"
      )
      .run();
    sraw
      .prepare(
        "INSERT INTO club_members (id, last_name, created_at, updated_at) VALUES ('m1', ?, 't', 't')"
      )
      .run(NOM_CLUB);
    const one = path.join(dir, 'one.bpm');
    const full = path.join(dir, 'full.bpm');
    await src.exportCompetitionToFile(c.id, one);
    await src.exportToFile(full);
    src.close();

    // Épreuve seule : aucun réglage, aucune ligne du Mode Club, nom absent des octets
    expect(fs.readFileSync(one).includes(NOM_CLUB)).toBe(false);
    const D = require('better-sqlite3-multiple-ciphers');
    const oneDb = new D(one);
    expect(oneDb.prepare('SELECT COUNT(*) n FROM club_members').get()).toEqual({ n: 0 });
    expect(oneDb.prepare("SELECT COUNT(*) n FROM app_settings WHERE key='language'").get()).toEqual(
      {
        n: 0,
      }
    );
    expect(oneDb.prepare('SELECT title FROM competitions').all()).toEqual([{ title: 'EPREUVE' }]);
    oneDb.close();
    // Toute la base : copie complète, inchangée
    const fullDb = new D(full);
    expect(fullDb.prepare('SELECT COUNT(*) n FROM club_members').get()).toEqual({ n: 1 });
    expect(
      fullDb.prepare("SELECT COUNT(*) n FROM app_settings WHERE key='language'").get()
    ).toEqual({
      n: 1,
    });
    fullDb.close();

    // Ouverture dans une base chiffrée déjà réglée : réglages gardés, club fusionné
    const dst = new DatabaseManager(path.join(dir, 'bellepoule.db'));
    await dst.open(path.join(dir, 'bellepoule.db'), { encryptionKey: Buffer.alloc(32, 3) });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const draw = (dst as any).db;
    draw
      .prepare(
        "INSERT INTO app_settings (key, value, updated_at) VALUES ('language', '\"fr\"', 't')"
      )
      .run();
    await dst.mergeFromFile(full);
    expect(draw.prepare("SELECT value FROM app_settings WHERE key='language'").get()).toEqual({
      value: '"fr"',
    });
    expect(draw.prepare('SELECT last_name FROM club_members').all()).toEqual([
      { last_name: NOM_CLUB },
    ]);
    dst.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
