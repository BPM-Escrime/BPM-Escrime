/**
 * BPM - Escrime - Espace disque du serveur (ADR-0095 § 10) : règle pure, mesures injectées.
 * Avertissement à partir de 80 % utilisés. Ni Node, ni fs ici.
 * Licensed under GPL-3.0
 */

/** Seuil d'avertissement de la console, en pourcentage d'espace utilisé (ADR-0095 § 10) */
export const DISK_WARNING_PERCENT = 80;

export interface DiskUsage {
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  /** 0 à 100, arrondi à l'entier le plus proche */
  usedPercent: number;
  /** Vrai à partir de 80 % */
  warning: boolean;
}

/** Mesure illisible (négative, non finie, libre > total) ou volume vide : null, jamais d'alerte inventée */
export function diskUsage(totalBytes: number, freeBytes: number): DiskUsage | null {
  if (
    !Number.isFinite(totalBytes) ||
    !Number.isFinite(freeBytes) ||
    totalBytes <= 0 ||
    freeBytes < 0 ||
    freeBytes > totalBytes
  ) {
    return null;
  }
  const usedBytes = totalBytes - freeBytes;
  const exact = (usedBytes / totalBytes) * 100;
  return {
    totalBytes,
    freeBytes,
    usedBytes,
    usedPercent: Math.round(exact),
    warning: exact >= DISK_WARNING_PERCENT,
  };
}
