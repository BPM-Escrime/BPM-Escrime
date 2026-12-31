/**
 * BPM - Escrime - Bibliothèque des règlements artistiques du poste (#3081, docs/adr/0125 § 4)
 * Licensed under GPL-3.0
 */
import type { Migration } from './index';

export const RULES_PROFILES_MIGRATION: Migration = {
  version: 73,
  description:
    'Règlements artistiques personnalisés : table rules_profiles, un document JSON par ligne (docs/adr/0125)',
  up(db) {
    // Personnalisés seulement : les officiels sont des constantes du code
    db.run(`
      CREATE TABLE IF NOT EXISTS rules_profiles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        document TEXT NOT NULL,
        revision INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
  },
};
