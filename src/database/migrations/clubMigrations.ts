/**
 * BPM - Escrime - Migrations du Mode Club (#1872), hors de migrations.ts (plafond de taille)
 * Licensed under GPL-3.0
 */
import type { Migration } from './index';

export const CLUB_MIGRATIONS: Migration[] = [
  {
    version: 62,
    description:
      'Mode Club : exercices propres au club, club_exercises.club_id, copie par club (docs/adr/0085)',
    up(db) {
      try {
        db.run(`ALTER TABLE club_exercises ADD COLUMN club_id TEXT`);
      } catch {
        /* colonne déjà présente */
      }
      // Exercices existants et aucun club : le club par défaut (comme à la migration 28) les reçoit
      db.run(`
        INSERT OR IGNORE INTO clubs (id, name, logo, strip_count, created_at, updated_at)
        SELECT 'club-default', '', NULL, 1,
          strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
        WHERE EXISTS (SELECT 1 FROM club_exercises WHERE club_id IS NULL)
          AND NOT EXISTS (SELECT 1 FROM clubs)
      `);
      // Une copie (nouvel identifiant) pour chaque club autre que le premier, par date de création
      db.run(`
        INSERT INTO club_exercises
          (id, title, category, minutes, details, images, age_categories, weapons,
           created_at, updated_at, club_id)
        SELECT
          lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
            substr(lower(hex(randomblob(2))), 2) || '-' ||
            substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) ||
            '-' || lower(hex(randomblob(6))),
          e.title, e.category, e.minutes, e.details, e.images, e.age_categories, e.weapons,
          e.created_at, e.updated_at, c.id
        FROM club_exercises e
        CROSS JOIN clubs c
        WHERE e.club_id IS NULL
          AND c.id <> (SELECT id FROM clubs ORDER BY created_at, id LIMIT 1)
      `);
      // Les originaux reviennent au premier club
      db.run(`
        UPDATE club_exercises
        SET club_id = (SELECT id FROM clubs ORDER BY created_at, id LIMIT 1)
        WHERE club_id IS NULL
      `);
      db.run(
        `CREATE INDEX IF NOT EXISTS idx_club_exercises_club ON club_exercises(club_id, category, title)`
      );
    },
  },
  {
    version: 63,
    description:
      'Mode Club : séances multi-armes, club_sessions.weapons, reprise de weapon (docs/adr/0086)',
    up(db) {
      try {
        db.run(`ALTER TABLE club_sessions ADD COLUMN weapons TEXT`);
      } catch {
        /* colonne déjà présente */
      }
      // Séance existante : liste d'un élément (l'arme principale `weapon` reste lue telle quelle)
      db.run(
        `UPDATE club_sessions SET weapons = weapon WHERE weapons IS NULL AND weapon IS NOT NULL`
      );
    },
  },
  {
    version: 64,
    description:
      'Mode Club : cartons reçus par combat, club_bouts.cards_a et cards_b (docs/adr/0094)',
    up(db) {
      // Lettres des cartons (B J R N P) reçus par chaque membre, une par carton ; NULL = inconnus
      for (const col of ['cards_a', 'cards_b']) {
        try {
          db.run(`ALTER TABLE club_bouts ADD COLUMN ${col} TEXT`);
        } catch {
          /* colonne déjà présente */
        }
      }
    },
  },
  {
    version: 65,
    description:
      "Mode Club : import d'un .bpm de compétition, combats d'origine compétition, adversaire hors club, séance fictive, palmarès (docs/adr/0100)",
    up(db) {
      // Séance fictive d'une épreuve importée : kind = 'competition' (sans présences)
      try {
        db.run(`ALTER TABLE club_sessions ADD COLUMN kind TEXT NOT NULL DEFAULT 'club'`);
      } catch {
        /* colonne déjà présente */
      }
      // Pondération optionnelle des combats de compétition dans le classement ; NULL = désactivée
      try {
        db.run(`ALTER TABLE clubs ADD COLUMN competition_weight REAL`);
      } catch {
        /* colonne déjà présente */
      }
      // club_bouts : les deux côtés deviennent nullables (adversaire hors club) : reconstruction
      {
        db.run(`
          CREATE TABLE club_bouts_v65 (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            date TEXT NOT NULL,
            strip INTEGER,
            member_a_id TEXT,
            member_b_id TEXT,
            score_a INTEGER NOT NULL DEFAULT 0,
            score_b INTEGER NOT NULL DEFAULT 0,
            max_score INTEGER NOT NULL DEFAULT 5,
            winner_id TEXT,
            status TEXT NOT NULL DEFAULT 'pending',
            entry_mode TEXT NOT NULL DEFAULT 'master',
            weapon TEXT,
            started_at TEXT,
            finished_at TEXT,
            duration INTEGER,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            club_id TEXT,
            zones_a TEXT, zones_b TEXT,
            corps_a TEXT, corps_b TEXT,
            salves_a INTEGER, salves_b INTEGER,
            cards_a TEXT, cards_b TEXT,
            source TEXT NOT NULL DEFAULT 'club',
            competition_ref TEXT,
            source_match_id TEXT,
            phase TEXT,
            opponent_name TEXT,
            opponent_club TEXT,
            opponent_license TEXT,
            CHECK (member_a_id IS NOT NULL OR member_b_id IS NOT NULL)
          )
        `);
        db.run(`
          INSERT INTO club_bouts_v65 (id, session_id, date, strip, member_a_id, member_b_id,
            score_a, score_b, max_score, winner_id, status, entry_mode, weapon, started_at,
            finished_at, duration, created_at, updated_at, club_id, zones_a, zones_b, corps_a,
            corps_b, salves_a, salves_b, cards_a, cards_b)
          SELECT id, session_id, date, strip, member_a_id, member_b_id,
            score_a, score_b, max_score, winner_id, status, entry_mode, weapon, started_at,
            finished_at, duration, created_at, updated_at, club_id, zones_a, zones_b, corps_a,
            corps_b, salves_a, salves_b, cards_a, cards_b
          FROM club_bouts
        `);
        db.run(`DROP TABLE club_bouts`);
        db.run(`ALTER TABLE club_bouts_v65 RENAME TO club_bouts`);
        db.run(`CREATE INDEX IF NOT EXISTS idx_club_bouts_session ON club_bouts(session_id)`);
        db.run(`CREATE INDEX IF NOT EXISTS idx_club_bouts_date ON club_bouts(date)`);
        db.run(`CREATE INDEX IF NOT EXISTS idx_club_bouts_a ON club_bouts(member_a_id, date)`);
        db.run(`CREATE INDEX IF NOT EXISTS idx_club_bouts_b ON club_bouts(member_b_id, date)`);
        db.run(`CREATE INDEX IF NOT EXISTS idx_club_bouts_club ON club_bouts(club_id, date)`);
      }
      // Idempotence : un combat de compétition n'est importé qu'une fois par club
      db.run(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_club_bouts_source
        ON club_bouts(club_id, competition_ref, source_match_id)
        WHERE competition_ref IS NOT NULL AND source_match_id IS NOT NULL
      `);
      // Un import = un fichier .bpm (empreinte SHA-256) ; ses épreuves, ses comptes
      db.run(`
        CREATE TABLE IF NOT EXISTS club_competition_imports (
          id TEXT PRIMARY KEY,
          club_id TEXT NOT NULL,
          file_name TEXT NOT NULL DEFAULT '',
          file_hash TEXT NOT NULL,
          imported_at TEXT NOT NULL,
          competitions TEXT NOT NULL DEFAULT '[]',
          bouts INTEGER NOT NULL DEFAULT 0,
          members INTEGER NOT NULL DEFAULT 0,
          skipped INTEGER NOT NULL DEFAULT 0
        )
      `);
      db.run(
        `CREATE INDEX IF NOT EXISTS idx_club_competition_imports_club ON club_competition_imports(club_id, imported_at)`
      );
      // Palmarès : rang final d'un membre dans une épreuve importée
      db.run(`
        CREATE TABLE IF NOT EXISTS club_competition_results (
          id TEXT PRIMARY KEY,
          club_id TEXT NOT NULL,
          import_id TEXT NOT NULL,
          member_id TEXT NOT NULL,
          competition_ref TEXT NOT NULL,
          title TEXT NOT NULL DEFAULT '',
          date TEXT NOT NULL,
          weapon TEXT,
          category TEXT,
          rank INTEGER,
          participants INTEGER NOT NULL DEFAULT 0
        )
      `);
      db.run(
        `CREATE INDEX IF NOT EXISTS idx_club_competition_results_member ON club_competition_results(member_id, date)`
      );
      db.run(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_club_competition_results_unique ON club_competition_results(club_id, competition_ref, member_id)`
      );
      // Correspondances tireur du .bpm → membre, gardées pour l'import suivant
      db.run(`
        CREATE TABLE IF NOT EXISTS club_import_mappings (
          club_id TEXT NOT NULL,
          fencer_key TEXT NOT NULL,
          member_id TEXT,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (club_id, fencer_key)
        )
      `);
    },
  },
  {
    version: 66,
    description: 'Mode Club : diplôme du maître d’armes, club_coaches.diploma (docs/adr/0103)',
    up(db) {
      // PDF ou image en data URL ; NULL = aucun diplôme
      try {
        db.run(`ALTER TABLE club_coaches ADD COLUMN diploma TEXT`);
      } catch {
        /* colonne déjà présente */
      }
    },
  },
];
