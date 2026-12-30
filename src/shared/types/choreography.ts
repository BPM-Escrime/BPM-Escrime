/**
 * BPM - Escrime - Bibliothèque de chorégraphies : lignes rendues par le contrat (docs/adr/0027)
 * Licensed under GPL-3.0
 */
import type {
  Choreography,
  ChoreographyDiscipline,
  ChoreographyTerm,
} from '../domain/choreography';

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

export type ChoreographyFileFormat = 'chore' | 'bpchoreo' | 'xlsx';

export interface ChoreographyFile {
  fileName: string;
  /** Contenu du fichier en base64 (ADR-0021 : jamais un chemin) */
  content: string;
}

export interface ChoreographyVocabulary {
  /** null : vocabulaire du poste */
  clubId: string | null;
  terms: ChoreographyTerm[];
  /** 0 : rien d'enregistré */
  revision: number;
}
