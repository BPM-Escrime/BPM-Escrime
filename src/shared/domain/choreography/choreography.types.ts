/**
 * BPM - Escrime - Document chorégraphie (docs/adr/0027 § 1) : les trois niveaux du .chore
 * (séquence → action → mouvement) et les champs propres à BPM, tous facultatifs.
 * Licensed under GPL-3.0
 */

import type { DocumentGesture } from './gestures';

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

/** Programme d'une phrase en escrime artistique classique (docs/adr/0125 § 9) */
export const SEQUENCE_PROGRAMS = ['technique', 'free'] as const;
export type SequenceProgram = (typeof SEQUENCE_PROGRAMS)[number];

/** Formes d'une cellule de Kata : liste fermée, aucun texte libre au journal (docs/adr/0125 § 9) */
export const KATA_FORMS = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6'] as const;
export type KataForm = (typeof KATA_FORMS)[number];

/** Colonnes « Offensive », « Position » et haute / basse du modèle FFE (docs/adr/0027 § 1) */
export const ATTACK_KINDS = ['attack', 'feint'] as const;
export type AttackKind = (typeof ATTACK_KINDS)[number];

export const LINE_HEIGHTS = ['high', 'low'] as const;
export type LineHeight = (typeof LINE_HEIGHTS)[number];

/** Positions de parade, de 1 à 9 */
export const MAX_LINE = 9;

/** Unités et repère des champs de scène : docs/adr/0123 § « Document et vocabulaire » */
export const AUDIENCE_SIDES = ['front', 'back', 'left', 'right'] as const;
export type AudienceSide = (typeof AUDIENCE_SIDES)[number];

export const WEAPON_KINDS = [
  'none',
  'saber',
  'staffSaber',
  'sword',
  'dagger',
  'staff',
  'other',
] as const;
export type WeaponKind = (typeof WEAPON_KINDS)[number];

/** Couleur choisie, seule forme admise (docs/adr/0123 § « Apparence ») */
export const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** Apparence d'un combattant ; champ absent : rendu par défaut */
export interface FighterLook {
  suit?: string;
  mask?: string;
  bladeRight?: string;
  bladeLeft?: string;
  /** Lame lumineuse */
  glow?: boolean;
}

export const LOOK_COLORS = ['suit', 'mask', 'bladeRight', 'bladeLeft'] as const;

export const STAGE_LIMITS = {
  sizeCm: 10_000,
  coordinateCm: 10_000,
  durationMs: 3_600_000,
  speechChars: 500,
  decorItems: 30,
  decorChars: 100,
} as const;

export interface ChoreographyStage {
  widthCm: number;
  depthCm: number;
  audience: AudienceSide;
  /** Couleurs d'ambiance : fond et sol du plateau */
  backdrop?: string;
  floor?: string;
}

export interface ChoreographyPosition {
  xCm: number;
  yCm: number;
  facingDeg: number;
}

export interface FighterWeapons {
  right: WeaponKind;
  left: WeaponKind;
}

export interface ChoreographyFighter {
  /** Identifiant dans le document, ≥ 1 (0 = « aucun » dans les cibles) */
  id: number;
  lastName: string;
  firstName: string;
  license: string;
  captain: boolean;
  start?: ChoreographyPosition;
  weapons?: FighterWeapons;
  look?: FighterLook;
}

export interface ChoreographyAssistant {
  lastName: string;
  firstName: string;
  license: string;
  role: string;
  /** Place d'un figurant sur le plateau, fixe (docs/adr/0123) */
  position?: ChoreographyPosition;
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
  /** Réplique dite pendant l'action, montrée en bulle */
  speech?: string;
  role?: MoveRole;
  attack?: AttackKind;
  /** Position de parade */
  line?: number;
  lineHeight?: LineHeight;
  level?: TechniqueLevel;
  imposed?: ImposedReference;
  /** Place atteinte à la fin du mouvement */
  position?: ChoreographyPosition;
}

/** Un instant : les mouvements simultanés des combattants */
export interface ChoreographyAction {
  moves: ChoreographyMove[];
  durationMs?: number;
}

export interface ChoreographySequence {
  type: SequenceType;
  description: string;
  startMs?: number;
  endMs?: number;
  pauseMs?: number;
  /** Difficulté confirmée ; absente : seulement proposée (`phraseDifficulty`) */
  difficulty?: TechniqueLevel;
  program?: SequenceProgram;
  /** Forme imposée, sur une cellule seulement */
  form?: KataForm;
  actions: ChoreographyAction[];
}

/** Élément de décor : rectangle aligné au plateau, centré sur sa place */
export interface ChoreographyDecor {
  label: string;
  xCm: number;
  yCm: number;
  widthCm: number;
  depthCm: number;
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
  stage?: ChoreographyStage;
  decor?: ChoreographyDecor[];
  /** Copie des gestes réglés employés (docs/adr/0123) */
  gestures?: DocumentGesture[];
}

/** Arme du Mode Club d'une discipline : escrime artistique « A », sabre laser « L » */
export function choreographyWeapon(discipline: ChoreographyDiscipline): 'A' | 'L' {
  return discipline === 'artistic' ? 'A' : 'L';
}
