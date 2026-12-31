/**
 * BPM - Escrime - Bibliothèque de chorégraphies (#2164, docs/adr/0027 § 3)
 * Licensed under GPL-3.0
 */
import { DAY_SPLITS_MIGRATION } from './daySplitsMigration';
import type { Migration } from './index';
import { DAY_REFEREE_ATTENDANCE_MIGRATION } from './dayRefereeAttendanceMigration';
import { MATCH_CARDS_NULLABLE_MIGRATION } from './matchCardsNullableMigration';
import { RULES_PROFILES_MIGRATION } from './rulesProfilesMigration';
import { SALVES_MIGRATION } from './salvesMigration';

export const CHOREOGRAPHY_MIGRATION: Migration = {
  version: 68,
  description: 'Chorégraphies : table choreographies, un document JSON par ligne (docs/adr/0027)',
  up(db) {
    // Pas de tables par phrase, action ou mouvement ; club_id NULL = hors Mode Club
    db.run(`
      CREATE TABLE IF NOT EXISTS choreographies (
        id TEXT PRIMARY KEY,
        club_id TEXT,
        title TEXT NOT NULL DEFAULT '',
        discipline TEXT NOT NULL,
        document TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
    db.run(`CREATE INDEX IF NOT EXISTS idx_choreographies_club ON choreographies(club_id, title)`);
  },
};

export const CHOREOGRAPHY_VOCABULARY_MIGRATION: Migration = {
  version: 69,
  description: 'Chorégraphies : vocabulaire du club, un document JSON par club (docs/adr/0027)',
  up(db) {
    db.run(`
      CREATE TABLE IF NOT EXISTS choreography_vocabularies (
        club_id TEXT PRIMARY KEY,
        document TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      )
    `);
  },
};

/** Dernières migrations, hors de migrations.ts (plafond de taille) */
export const LATE_MIGRATIONS: Migration[] = [
  MATCH_CARDS_NULLABLE_MIGRATION,
  CHOREOGRAPHY_MIGRATION,
  CHOREOGRAPHY_VOCABULARY_MIGRATION,
  DAY_REFEREE_ATTENDANCE_MIGRATION,
  SALVES_MIGRATION,
  DAY_SPLITS_MIGRATION,
  RULES_PROFILES_MIGRATION,
];
