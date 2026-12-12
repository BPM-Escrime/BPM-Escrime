/**
 * BPM - Escrime - Migration 59 : indisponibilités datées des arbitres et des pistes d'une journée
 * (docs/adr/0068, #2700). Fichier à part : migrations.ts est plafonné (check:quality).
 * Licensed under GPL-3.0
 */
import type { Migration } from './index';

export const DAY_UNAVAILABILITY_MIGRATION: Migration = {
  version: 59,
  description:
    "Indisponibilités datées des arbitres et des pistes d'une journée : table event_day_unavailability (docs/adr/0068, #2700)",
  up(db) {
    db.run(`
        CREATE TABLE IF NOT EXISTS event_day_unavailability (
          id TEXT PRIMARY KEY,
          event_day_id TEXT NOT NULL,
          resource TEXT NOT NULL,
          day_referee_id TEXT,
          strip INTEGER,
          start_at TEXT,
          end_at TEXT,
          reason TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (event_day_id) REFERENCES event_days(id) ON DELETE CASCADE,
          FOREIGN KEY (day_referee_id) REFERENCES event_day_referees(id) ON DELETE CASCADE
        )
      `);
    db.run(
      `CREATE INDEX IF NOT EXISTS idx_event_day_unavailability_day ON event_day_unavailability(event_day_id)`
    );
  },
};
