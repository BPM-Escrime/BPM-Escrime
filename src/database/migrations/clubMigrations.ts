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
];
