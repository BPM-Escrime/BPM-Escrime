/**
 * BPM - Escrime - Document chorégraphie (docs/adr/0027 § 1) : les trois niveaux du .chore
 * (séquence → action → mouvement) et les champs propres à BPM, tous facultatifs.
 * Licensed under GPL-3.0
 */

export const CHOREOGRAPHY_SCHEMA_VERSION = 1;

export const CHOREOGRAPHY_DISCIPLINES = [
  'artistic',
  'laserTechnical',
  'laserChoreography',
] as const;
export type ChoreographyDiscipline = (typeof CHOREOGRAPHY_DISCIPLINES)[number];

/** Phrase d'armes, cellule (forme imposée), connexion, jeu, salut */
export const SEQUENCE_TYPES = ['phrase', 'cell', 'connection', 'stage', 'salute'] as const;
export type SequenceType = (typeof SEQUENCE_TYPES)[number];

export const MOVE_ROLES = ['action', 'reaction'] as const;
export type MoveRole = (typeof MOVE_ROLES)[number];

export const TECHNIQUE_LEVELS = ['simple', 'compound', 'advanced'] as const;
export type TechniqueLevel = (typeof TECHNIQUE_LEVELS)[number];

export interface ChoreographyFighter {
  /** Identifiant dans le document, ≥ 1 (0 = « aucun » dans les cibles) */
  id: number;
  lastName: string;
  firstName: string;
  license: string;
  captain: boolean;
}

export interface ChoreographyAssistant {
  lastName: string;
  firstName: string;
  license: string;
  role: string;
}

export interface HandMove {
  technique: string;
  zone: string;
  /** Identifiant du combattant visé, 0 = aucun */
  target: number;
}

/** Référence d'imposé : forme, brique, passe */
export interface ImposedReference {
  form: string;
  brick: string;
  pass: string;
}

export interface ChoreographyMove {
  fighterId: number;
  rightHand: HandMove;
  leftHand: HandMove;
  footwork: string;
  force: string;
  comment: string;
  role?: MoveRole;
  level?: TechniqueLevel;
  imposed?: ImposedReference;
}

/** Un instant : les mouvements simultanés des combattants */
export interface ChoreographyAction {
  moves: ChoreographyMove[];
}

export interface ChoreographySequence {
  type: SequenceType;
  description: string;
  startMs?: number;
  endMs?: number;
  pauseMs?: number;
  actions: ChoreographyAction[];
}

export interface Choreography {
  schemaVersion: typeof CHOREOGRAPHY_SCHEMA_VERSION;
  discipline: ChoreographyDiscipline;
  title: string;
  plot: string;
  club: string;
  /** Durées en texte libre, comme dans le .chore (lecture : `parseChoreDuration`) */
  duration: string;
  opposition: string;
  /** Mouvement d'ensemble : distingue bataille et ensemble à partir de 3 combattants */
  ensemble: boolean;
  fighters: ChoreographyFighter[];
  assistants: ChoreographyAssistant[];
  sequences: ChoreographySequence[];
}

/** Arme du Mode Club d'une discipline : escrime artistique « A », sabre laser « L » */
export function choreographyWeapon(discipline: ChoreographyDiscipline): 'A' | 'L' {
  return discipline === 'artistic' ? 'A' : 'L';
}
