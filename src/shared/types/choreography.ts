/**
 * BPM - Escrime - Bibliothèque de chorégraphies : lignes rendues par le contrat (docs/adr/0027)
 * Licensed under GPL-3.0
 */
import type { Choreography, ChoreographyDiscipline } from '../domain/choreography';

export interface ChoreographySummary {
  id: string;
  clubId: string | null;
  title: string;
  discipline: ChoreographyDiscipline;
  /** Arme du Mode Club dérivée de la discipline (portées d'arme, ADR-0054 § 3) */
  weapon: 'A' | 'L';
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChoreographyRecord extends ChoreographySummary {
  document: Choreography;
}

export type ChoreographyFileFormat = 'chore' | 'bpchoreo';

export interface ChoreographyFile {
  fileName: string;
  /** Contenu UTF-8 en base64 (ADR-0021 : jamais un chemin) */
  content: string;
}

/** Arme du Mode Club d'une discipline : escrime artistique « A », sabre laser « L » */
export function choreographyWeapon(discipline: ChoreographyDiscipline): 'A' | 'L' {
  return discipline === 'artistic' ? 'A' : 'L';
}
