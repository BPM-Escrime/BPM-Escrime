/** Types d'entraînement partagés entre le process principal et le renderer (extraits de preload.ts, plafond 1500 lignes) */

export interface TrainingCustomRules {
  matchDurationSeconds: number;
  allowedZones: string[];
  disableSuddenDeath: boolean;
  bodyZones?: boolean; // zones du corps dès le départ (docs/adr/0055)
  /** Mode démo : matchs aléatoires joués automatiquement */
  demo?: boolean;
}

export interface TrainingMatchRecord {
  id: string;
  arenaId: string;
  arenaNumber: number;
  weapon: string;
  scoreA: number;
  scoreB: number;
  durationSec: number;
  finishedAt: string;
  /** Salves comptées par la tablette (Sabre Laser, entraînement et Mode Club), si comptées */
  salvesA?: number;
  salvesB?: number;
}

/** Coordonnées du serveur d'entraînement renvoyées au renderer */
export interface TrainingServerInfo {
  url: string;
  ip: string;
  port: number;
  useHttps: boolean;
  certFingerprint?: string;
}

/**
 * Avis du serveur d'entraînement à l'écran (onTrainingActivity, docs/adr/0022), union typée par
 * `kind`. Match fini sur une tablette : dernière ligne de l'historique, null s'il est vide.
 */
export type TrainingActivity = { kind: 'match_finished'; record: TrainingMatchRecord | null };
