/**
 * BPM - Escrime - Épreuves choisies et pointage unique des arbitres de la journée
 * (#2497, docs/adr/0112)
 * Licensed under GPL-3.0
 */
import type { Migration } from './index';

export const DAY_REFEREE_ATTENDANCE_MIGRATION: Migration = {
  version: 70,
  description:
    'Arbitres de la journée : pointage unique (present) et épreuves choisies (competition_ids), docs/adr/0112',
  up(db) {
    // NULL = comportement antérieur : pointage par épreuve, toutes les épreuves
    for (const column of ['present INTEGER', 'competition_ids TEXT']) {
      try {
        db.run(`ALTER TABLE event_day_referees ADD COLUMN ${column}`);
      } catch {
        /* colonne déjà présente */
      }
    }
  },
};
