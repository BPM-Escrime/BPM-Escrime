import { describe, it, expect } from 'vitest';
import { keepOnlyCompetition, mergeAttachedDatabase } from './competitionArchive';
import { Category, Weapon } from '../shared/types';
import { createDefaultCustomFormula } from '../shared/utils/tournamentTemplates';
import { formulaFromCustom, formulaOf, legacyFormulaOf } from '../shared/domain/formula/formulaV2';

// better-sqlite3 natif : recompilé pour Electron en CI (postinstall) → test ignoré si non chargeable
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let Database: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Database = require('better-sqlite3-multiple-ciphers');
  new Database(':memory:').close();
} catch {
  Database = null;
}

const SCHEMA = `
  CREATE TABLE competitions (id TEXT PRIMARY KEY, title TEXT);
  CREATE TABLE phases (id TEXT PRIMARY KEY, competition_id TEXT NOT NULL,
    FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE);
  CREATE TABLE pools (id TEXT PRIMARY KEY, phase_id TEXT NOT NULL);
  CREATE TABLE pool_signatures (id TEXT PRIMARY KEY, pool_id TEXT);
  CREATE TABLE fencers (id TEXT PRIMARY KEY, competition_id TEXT NOT NULL, last_name TEXT);
  CREATE TABLE session_state (competition_id TEXT PRIMARY KEY, state_json TEXT);
  CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY);
`;

const seed = (db: any, id: string, state: string) => {
  db.prepare('INSERT INTO competitions VALUES (?, ?)').run(id, `Compet ${id}`);
  db.prepare('INSERT INTO phases VALUES (?, ?)').run(`ph-${id}`, id);
  db.prepare('INSERT INTO fencers VALUES (?, ?, ?)').run(`f-${id}`, id, 'Dupont');
  db.prepare('INSERT INTO session_state VALUES (?, ?)').run(id, state);
};

describe.skipIf(!Database)('competitionArchive (#1117)', () => {
  it('keepOnlyCompetition ne garde que la compétition demandée', () => {
    const db = new Database(':memory:');
    db.exec(SCHEMA);
    seed(db, 'a', '{}');
    seed(db, 'b', '{}');
    keepOnlyCompetition(db, 'a');
    expect(db.prepare('SELECT id FROM competitions').all()).toEqual([{ id: 'a' }]);
    expect(db.prepare('SELECT id FROM fencers').all()).toEqual([{ id: 'f-a' }]);
    expect(db.prepare('SELECT id FROM phases').all()).toEqual([{ id: 'ph-a' }]);
    expect(db.prepare('SELECT competition_id FROM session_state').all()).toEqual([
      { competition_id: 'a' },
    ]);
  });

  it('keepOnlyCompetition ne garde que la journée de la compétition (#1714)', () => {
    const db = new Database(':memory:');
    db.exec(SCHEMA.replace('title TEXT)', 'title TEXT, event_day_id TEXT)'));
    db.exec(`
      CREATE TABLE event_days (id TEXT PRIMARY KEY, name TEXT);
      CREATE TABLE event_day_referees (id TEXT PRIMARY KEY, event_day_id TEXT NOT NULL,
        FOREIGN KEY (event_day_id) REFERENCES event_days(id) ON DELETE CASCADE);
      -- Indisponibilités datées (docs/adr/0068) : élaguées même sans clé étrangère
      CREATE TABLE event_day_unavailability (id TEXT PRIMARY KEY, event_day_id TEXT NOT NULL);
      -- Plan publié et blocs déplacés (docs/adr/0079) : suivent la journée
      CREATE TABLE event_day_plan_versions (event_day_id TEXT NOT NULL, version INTEGER);
      CREATE TABLE event_day_plan_pins (event_day_id TEXT NOT NULL, block_id TEXT);
    `);
    db.exec(`
      INSERT INTO event_days VALUES ('d1', 'NEC'), ('d2', 'Autre');
      INSERT INTO event_day_referees VALUES ('r1', 'd1'), ('r2', 'd2');
      INSERT INTO event_day_unavailability VALUES ('w1', 'd1'), ('w2', 'd2');
      INSERT INTO event_day_plan_versions VALUES ('d1', 1), ('d2', 1);
      INSERT INTO event_day_plan_pins VALUES ('d1', 'x'), ('d2', 'y');
      INSERT INTO competitions VALUES ('a', 'A', 'd1'), ('b', 'B', 'd2'), ('c', 'C', NULL);
    `);
    keepOnlyCompetition(db, 'a');
    expect(db.prepare('SELECT id FROM event_days').all()).toEqual([{ id: 'd1' }]);
    expect(db.prepare('SELECT id FROM event_day_referees').all()).toEqual([{ id: 'r1' }]);
    expect(db.prepare('SELECT id FROM event_day_unavailability').all()).toEqual([{ id: 'w1' }]);
    expect(db.prepare('SELECT event_day_id FROM event_day_plan_versions').all()).toEqual([
      { event_day_id: 'd1' },
    ]);
    expect(db.prepare('SELECT block_id FROM event_day_plan_pins').all()).toEqual([
      { block_id: 'x' },
    ]);
    keepOnlyCompetition(db, 'zzz');
    expect(db.prepare('SELECT id FROM event_days').all()).toEqual([]);
  });

  it("mergeAttachedDatabase importe la compétition et remplace l'état existant", () => {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(SCHEMA);
    seed(db, 'keep', '{"phase":1}');
    seed(db, 'a', '{"phase":1}');
    db.prepare("INSERT INTO fencers VALUES ('stale', 'a', 'Ancien')").run();

    db.exec("ATTACH DATABASE ':memory:' AS src");
    db.exec(SCHEMA.replace(/CREATE TABLE /g, 'CREATE TABLE src.'));
    db.prepare("INSERT INTO src.competitions VALUES ('a', 'Compet a')").run();
    db.prepare("INSERT INTO src.phases VALUES ('ph-a', 'a')").run();
    db.prepare("INSERT INTO src.fencers VALUES ('f-a', 'a', 'Dupont')").run();
    db.prepare('INSERT INTO src.session_state VALUES (?, ?)').run('a', '{"phase":4}');
    db.prepare('INSERT INTO src.schema_migrations VALUES (99)').run();

    const ids = mergeAttachedDatabase(db, 'src', id => {
      db.prepare('DELETE FROM fencers WHERE competition_id = ?').run(id);
      db.prepare('DELETE FROM competitions WHERE id = ?').run(id);
    });

    expect(ids).toEqual(['a']);
    expect(
      db.prepare("SELECT state_json FROM session_state WHERE competition_id='a'").get()
    ).toEqual({ state_json: '{"phase":4}' });
    expect(db.prepare("SELECT id FROM fencers WHERE competition_id='a'").all()).toEqual([
      { id: 'f-a' },
    ]);
    expect(db.prepare("SELECT id FROM competitions WHERE id='keep'").get()).toEqual({
      id: 'keep',
    });
    expect(db.prepare('SELECT COUNT(*) n FROM main.schema_migrations').get()).toEqual({ n: 0 });
  });

  it("mergeAttachedDatabase purge les orphelins au lieu d'échouer (FOREIGN KEY)", () => {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(SCHEMA);
    db.exec("ATTACH DATABASE ':memory:' AS src");
    db.exec(SCHEMA.replace(/CREATE TABLE /g, 'CREATE TABLE src.'));
    db.prepare("INSERT INTO src.competitions VALUES ('a', 'Compet a')").run();
    db.prepare("INSERT INTO src.phases VALUES ('ph-a', 'a')").run();
    // phase orpheline : compétition parente absente de l'archive
    db.pragma('foreign_keys = OFF');
    db.prepare("INSERT INTO src.phases VALUES ('ph-x', 'absente')").run();
    db.pragma('foreign_keys = ON');

    expect(() => mergeAttachedDatabase(db, 'src', () => undefined)).not.toThrow();
    expect(db.prepare('SELECT id FROM phases').all()).toEqual([{ id: 'ph-a' }]);
  });

  it('keepOnlyCompetition retire poules et matchs des autres compétitions', () => {
    const db = new Database(':memory:');
    db.exec(SCHEMA);
    db.exec(`
      CREATE TABLE pool_fencers (pool_id TEXT, fencer_id TEXT, PRIMARY KEY (pool_id, fencer_id));
      CREATE TABLE matches (id TEXT PRIMARY KEY, pool_id TEXT, fencer_a_id TEXT, fencer_b_id TEXT);
      CREATE TABLE match_touches (id TEXT PRIMARY KEY, match_id TEXT NOT NULL,
        FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE);
    `);
    for (const id of ['a', 'b']) {
      seed(db, id, '{}');
      db.prepare('INSERT INTO pools VALUES (?, ?)').run(`p-${id}`, `ph-${id}`);
      db.prepare('INSERT INTO pool_fencers VALUES (?, ?)').run(`p-${id}`, `f-${id}`);
      db.prepare('INSERT INTO matches VALUES (?, ?, ?, ?)').run(`m-${id}`, `p-${id}`, null, null);
      db.prepare('INSERT INTO matches VALUES (?, ?, ?, ?)').run(`t-${id}`, null, `f-${id}`, null);
      db.prepare('INSERT INTO match_touches VALUES (?, ?)').run(`mt-${id}`, `m-${id}`);
    }
    keepOnlyCompetition(db, 'a');
    expect(db.prepare('SELECT id FROM pools').all()).toEqual([{ id: 'p-a' }]);
    expect(db.prepare('SELECT pool_id FROM pool_fencers').all()).toEqual([{ pool_id: 'p-a' }]);
    expect(db.prepare('SELECT id FROM matches ORDER BY id').all()).toEqual([
      { id: 'm-a' },
      { id: 't-a' },
    ]);
    expect(db.prepare('SELECT id FROM match_touches').all()).toEqual([{ id: 'mt-a' }]);
  });

  it('keepOnlyCompetition : cartons des autres épreuves retirés, sans clé étrangère (ADR-0104)', () => {
    const db = new Database(':memory:');
    db.exec(SCHEMA);
    db.exec('CREATE TABLE match_cards (id TEXT PRIMARY KEY, match_id TEXT, fencer_id TEXT)');
    for (const id of ['a', 'b']) {
      seed(db, id, '{}');
      db.prepare('INSERT INTO match_cards VALUES (?, ?, ?)').run(
        `k-${id}`,
        `${id}-cons`,
        `f-${id}`
      );
    }
    keepOnlyCompetition(db, 'a');
    expect(db.prepare('SELECT id FROM match_cards').all()).toEqual([{ id: 'k-a' }]);
  });

  it('archive .bpm d’une épreuve d’avant la formule unique : réglages recopiés tels quels, sans conversion (ADR-0036, 2026-11-30)', () => {
    const db = new Database(':memory:');
    const withSettings = SCHEMA.replace('title TEXT)', 'title TEXT, settings TEXT)');
    db.exec(withSettings);
    db.exec("ATTACH DATABASE ':memory:' AS src");
    db.exec(withSettings.replace(/CREATE TABLE /g, 'CREATE TABLE src.'));
    // Épreuve « Autre » 2.0 : customFormula v1, ni `formula` ni conversion attendue à l'import
    const customFormula = createDefaultCustomFormula();
    const old = JSON.stringify({ customFormula, poolRounds: 1 });
    db.prepare('INSERT INTO src.competitions VALUES (?, ?, ?)').run('a', 'Ancienne', old);
    mergeAttachedDatabase(db, 'src', () => undefined);
    const row = db.prepare("SELECT settings FROM competitions WHERE id='a'").get();
    expect(row).toEqual({ settings: old });
    // Relue par le décodage de l'ancien format, à l'identique de la v1 enregistrée
    const settings = JSON.parse(row.settings);
    const read = formulaOf({ weapon: Weapon.CUSTOM, category: Category.SENIOR, settings });
    expect(read).toEqual(
      legacyFormulaOf({ weapon: Weapon.CUSTOM, category: Category.SENIOR, settings })
    );
    expect(read).toEqual(formulaFromCustom(customFormula));
  });

  describe('réglages du poste et Mode Club (ADR-0108)', () => {
    const EXTRA = `
      CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT);
      CREATE TABLE clubs (id TEXT PRIMARY KEY, name TEXT);
      CREATE TABLE club_members (id TEXT PRIMARY KEY, last_name TEXT);
      CREATE TABLE club_loans (id TEXT PRIMARY KEY, member_id TEXT);
      CREATE TABLE venues (id TEXT PRIMARY KEY, name TEXT);
    `;

    it("l'ouverture ne fusionne pas app_settings : réglages du poste inchangés (§ 1)", () => {
      const db = new Database(':memory:');
      db.exec(SCHEMA + EXTRA);
      db.prepare("INSERT INTO app_settings VALUES ('language', 'fr', 't0')").run();
      db.exec("ATTACH DATABASE ':memory:' AS src");
      db.exec((SCHEMA + EXTRA).replace(/CREATE TABLE /g, 'CREATE TABLE src.'));
      db.prepare("INSERT INTO src.competitions VALUES ('a', 'Compet a')").run();
      db.prepare("INSERT INTO src.app_settings VALUES ('language', 'de', 't1')").run();
      db.prepare("INSERT INTO src.app_settings VALUES ('remoteHttps', 'false', 't1')").run();
      mergeAttachedDatabase(db, 'src', () => undefined);
      expect(db.prepare('SELECT key, value FROM app_settings ORDER BY key').all()).toEqual([
        { key: 'language', value: 'fr' },
      ]);
      expect(db.prepare("SELECT id FROM competitions WHERE id='a'").get()).toEqual({ id: 'a' });
    });

    it('les règlements artistiques du poste ne sortent ni n’entrent (docs/adr/0125 § 4)', () => {
      const db = new Database(':memory:');
      const table = 'CREATE TABLE rules_profiles (id TEXT PRIMARY KEY, name TEXT)';
      db.exec(`${SCHEMA}; ${table}`);
      db.exec("ATTACH DATABASE ':memory:' AS src");
      db.exec(`${SCHEMA}; ${table}`.replace(/CREATE TABLE /g, 'CREATE TABLE src.'));
      db.prepare("INSERT INTO rules_profiles VALUES ('r1', 'Poste')").run();
      db.prepare("INSERT INTO src.rules_profiles VALUES ('r1', 'Archive'), ('r2', 'Autre')").run();
      db.prepare("INSERT INTO src.competitions VALUES ('a', 'Compet a')").run();
      mergeAttachedDatabase(db, 'src', () => undefined);
      expect(db.prepare('SELECT * FROM rules_profiles').all()).toEqual([
        { id: 'r1', name: 'Poste' },
      ]);
      keepOnlyCompetition(db, 'a');
      expect(db.prepare('SELECT * FROM rules_profiles').all()).toEqual([]);
    });

    it('le vocabulaire de chorégraphie du poste ne sort ni n’entre', () => {
      const VOC =
        'CREATE TABLE choreography_vocabularies (club_id TEXT PRIMARY KEY, document TEXT);';
      const db = new Database(':memory:');
      db.exec(SCHEMA + EXTRA + VOC);
      db.prepare("INSERT INTO choreography_vocabularies VALUES ('', 'poste')").run();
      db.exec("ATTACH DATABASE ':memory:' AS src");
      db.exec((SCHEMA + EXTRA + VOC).replace(/CREATE TABLE /g, 'CREATE TABLE src.'));
      db.prepare("INSERT INTO src.competitions VALUES ('a', 'Compet a')").run();
      db.prepare("INSERT INTO src.choreography_vocabularies VALUES ('', 'autre poste')").run();
      db.prepare("INSERT INTO src.choreography_vocabularies VALUES ('c1', 'club')").run();
      mergeAttachedDatabase(db, 'src', () => undefined);
      // Le Mode Club reste fusionné (ADR-0108 § 2)
      expect(
        db.prepare('SELECT document FROM choreography_vocabularies ORDER BY club_id').all()
      ).toEqual([{ document: 'poste' }, { document: 'club' }]);
      keepOnlyCompetition(db, 'a');
      expect(
        db.prepare("SELECT * FROM choreography_vocabularies WHERE club_id = ''").all()
      ).toEqual([]);
    });

    it("l'ouverture fusionne toujours le Mode Club et les salles (§ 2, § 4)", () => {
      const db = new Database(':memory:');
      db.exec(SCHEMA + EXTRA);
      db.exec("ATTACH DATABASE ':memory:' AS src");
      db.exec((SCHEMA + EXTRA).replace(/CREATE TABLE /g, 'CREATE TABLE src.'));
      db.prepare("INSERT INTO src.competitions VALUES ('a', 'Compet a')").run();
      db.prepare("INSERT INTO src.club_members VALUES ('m1', 'Martin')").run();
      db.prepare("INSERT INTO src.clubs VALUES ('c1', 'Club')").run();
      db.prepare("INSERT INTO src.venues VALUES ('v1', 'Salle')").run();
      mergeAttachedDatabase(db, 'src', () => undefined);
      expect(db.prepare('SELECT last_name FROM club_members').all()).toEqual([
        { last_name: 'Martin' },
      ]);
      expect(db.prepare('SELECT name FROM clubs').all()).toEqual([{ name: 'Club' }]);
      expect(db.prepare('SELECT name FROM venues').all()).toEqual([{ name: 'Salle' }]);
    });

    it("archive d'avant app_settings et le Mode Club : ouverture sans erreur", () => {
      const db = new Database(':memory:');
      db.exec(SCHEMA + EXTRA);
      db.exec("ATTACH DATABASE ':memory:' AS src");
      db.exec(SCHEMA.replace(/CREATE TABLE /g, 'CREATE TABLE src.'));
      db.prepare("INSERT INTO src.competitions VALUES ('a', 'Compet a')").run();
      expect(mergeAttachedDatabase(db, 'src', () => undefined)).toEqual(['a']);
    });

    it("l'export d'une épreuve sans réglages ni Mode Club, salles et épreuve intactes (§ 3)", () => {
      const db = new Database(':memory:');
      db.exec(SCHEMA + EXTRA);
      seed(db, 'a', '{}');
      seed(db, 'b', '{}');
      db.prepare("INSERT INTO app_settings VALUES ('language', 'fr', 't0')").run();
      db.prepare("INSERT INTO clubs VALUES ('c1', 'Club')").run();
      db.prepare("INSERT INTO club_members VALUES ('m1', 'Martin')").run();
      db.prepare("INSERT INTO club_loans VALUES ('l1', 'm1')").run();
      db.prepare("INSERT INTO venues VALUES ('v1', 'Salle')").run();
      keepOnlyCompetition(db, 'a');
      for (const table of ['app_settings', 'clubs', 'club_members', 'club_loans']) {
        expect(db.prepare(`SELECT COUNT(*) n FROM ${table}`).get()).toEqual({ n: 0 });
      }
      expect(db.prepare('SELECT id FROM venues').all()).toEqual([{ id: 'v1' }]);
      expect(db.prepare('SELECT id FROM competitions').all()).toEqual([{ id: 'a' }]);
      expect(db.prepare('SELECT id FROM fencers').all()).toEqual([{ id: 'f-a' }]);
    });

    it('garde-fou : une future table club_* est vidée par l’export, sans changer le code (§ 3)', () => {
      const db = new Database(':memory:');
      db.exec(SCHEMA);
      seed(db, 'a', '{}');
      // Table du Mode Club ajoutée plus tard : doit suivre la règle sans changer le code
      db.exec('CREATE TABLE club_futur (id TEXT PRIMARY KEY, nom TEXT)');
      db.prepare("INSERT INTO club_futur VALUES ('x', 'Dupont')").run();
      keepOnlyCompetition(db, 'a');
      expect(db.prepare('SELECT COUNT(*) n FROM club_futur').get()).toEqual({ n: 0 });
    });
  });
});
