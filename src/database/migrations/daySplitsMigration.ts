/**
 * BPM - Escrime - Migration 72 : épreuve répartie sur plusieurs journées (docs/adr/0119, #2703) :
 * une ligne par journée suivante. competitions.event_day_id reste la première journée.
 * Licensed under GPL-3.0
 */
import type { Migration } from './index';

export const DAY_SPLITS_MIGRATION: Migration = {
  version: 72,
  description:
    'Épreuve répartie sur plusieurs journées : table competition_day_splits (docs/adr/0119, #2703)',
  up(db) {
    db.run(`
        CREATE TABLE IF NOT EXISTS competition_day_splits (
          competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
          event_day_id   TEXT NOT NULL REFERENCES event_days(id) ON DELETE CASCADE,
          from_round     TEXT NOT NULL,
          scratch_at     TEXT,
          PRIMARY KEY (competition_id, event_day_id)
        )
      `);
  },
};
