/**
 * BPM - Escrime - Mesure de l'espace disque du dossier de données (ADR-0095 § 10)
 * Licensed under GPL-3.0
 */
import fs from 'fs';
import { diskUsage, type DiskUsage } from '../shared/domain/stations/diskUsage';

/** Volume du dossier donné ; null si le dossier ou la mesure est indisponible */
export function measureDisk(dir: string): DiskUsage | null {
  try {
    const stats = fs.statfsSync(dir);
    return diskUsage(stats.blocks * stats.bsize, stats.bavail * stats.bsize);
  } catch {
    return null;
  }
}
