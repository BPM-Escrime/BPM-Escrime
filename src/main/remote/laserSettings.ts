/**
 * BPM - Escrime - Réglages du poste « Sabre Laser » lus par le serveur distant (docs/adr/0056)
 * Entraînement et compétition ont chacun leur réglage ; illisible : valeur par défaut du code.
 * Licensed under GPL-3.0
 */
import type { DatabaseManager } from '../../database';

interface Source {
  db: DatabaseManager;
  isTrainingMode?: boolean;
}

function read(db: DatabaseManager, key: Parameters<DatabaseManager['settings']['getSetting']>[0]) {
  try {
    return db.settings.getSetting(key);
  } catch {
    return undefined;
  }
}

/** Bouton « CA » (contre-attaque) ; éteint par défaut dans les deux contextes */
export function laserCounterAttackEnabled(ctx: Source): boolean {
  const key = ctx.isTrainingMode ? 'laserCounterAttack' : 'laserCounterAttackCompetition';
  return read(ctx.db, key) === true;
}

/** Bouton Salve ; activé par défaut à l'entraînement, éteint en compétition */
export function laserSalveEnabled(ctx: Source): boolean {
  if (ctx.isTrainingMode) return read(ctx.db, 'laserSalve') !== false;
  return read(ctx.db, 'laserSalveCompetition') === true;
}
