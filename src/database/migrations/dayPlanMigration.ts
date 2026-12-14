/**
 * BPM - Escrime - Migration 60 : plan publié de la journée (docs/adr/0078, #2702) : versions
 * figées et blocs déplacés du brouillon. Fichier à part : migrations.ts est plafonné
 * (check:quality).
 * Licensed under GPL-3.0
 */
import type { Migration } from './index';

export const DAY_PLAN_MIGRATION: Migration = {
  version: 60,
  description:
    'Plan publié de la journée : tables event_day_plan_versions et event_day_plan_pins (docs/adr/0078, #2702)',
  up(db) {
    db.run(`
        CREATE TABLE IF NOT EXISTS event_day_plan_versions (
          event_day_id TEXT NOT NULL,
          version INTEGER NOT NULL,
          published_at TEXT NOT NULL,
          published_by TEXT,
          plan TEXT NOT NULL,
          PRIMARY KEY (event_day_id, version),
          FOREIGN KEY (event_day_id) REFERENCES event_days(id) ON DELETE CASCADE
        )
      `);
    db.run(`
        CREATE TABLE IF NOT EXISTS event_day_plan_pins (
          event_day_id TEXT NOT NULL,
          block_id TEXT NOT NULL,
          strips TEXT NOT NULL,
          start_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (event_day_id, block_id),
          FOREIGN KEY (event_day_id) REFERENCES event_days(id) ON DELETE CASCADE
        )
      `);
  },
};
