/**
 * BPM - Escrime - Migration 67 : cartons individuels sans motif (docs/adr/0104)
 * Licensed under GPL-3.0
 */
import type { Migration } from './index';

export const MATCH_CARDS_NULLABLE_MIGRATION: Migration = {
  version: 67,
  description:
    'Cartons individuels par le moteur : match_cards.reason et card_group nullables, carton d’appareil sans motif (docs/adr/0104)',
  up(db) {
    // SQLite ne relâche pas un NOT NULL : table reconstruite. Clé étrangère et cascade
    // conservées, lignes recopiées dans l'ordre rowid (orphelines écartées), index recréés.
    db.run(`
      CREATE TABLE match_cards_v67 (
        id TEXT PRIMARY KEY,
        match_id TEXT NOT NULL,
        fencer_id TEXT NOT NULL,
        card_type TEXT NOT NULL,
        reason TEXT,
        card_group INTEGER,
        timestamp TEXT NOT NULL,
        points_awarded INTEGER NOT NULL DEFAULT 0,
        resulting_exclusion INTEGER DEFAULT 0,
        FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
      )
    `);
    db.run(`
      INSERT INTO match_cards_v67
      SELECT id, match_id, fencer_id, card_type, reason, card_group, timestamp,
             points_awarded, resulting_exclusion
      FROM match_cards WHERE match_id IN (SELECT id FROM matches) ORDER BY rowid
    `);
    db.run(`DROP TABLE match_cards`);
    db.run(`ALTER TABLE match_cards_v67 RENAME TO match_cards`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_cards_match ON match_cards(match_id)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_cards_fencer ON match_cards(fencer_id)`);
  },
};
