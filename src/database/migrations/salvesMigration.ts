/**
 * BPM - Escrime - Migration 71 : salves du Sabre Laser sur les matchs d'épreuve (docs/adr/0056)
 * Licensed under GPL-3.0
 */
import type { Migration } from './index';

export const SALVES_MIGRATION: Migration = {
  version: 71,
  description:
    'Salves du Sabre Laser en compétition : matches.salves_a et salves_b (docs/adr/0056)',
  up(db) {
    // NULL = non comptées
    for (const col of ['salves_a', 'salves_b']) {
      try {
        db.run(`ALTER TABLE matches ADD COLUMN ${col} INTEGER`);
      } catch {
        /* colonne déjà présente */
      }
    }
  },
};
