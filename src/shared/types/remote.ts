/**
 * BPM - Escrime - Remote Score Entry Types
 * Licensed under GPL-3.0
 */

import { Fencer, Match } from '../types';

import type { ArenaInterruption } from '../domain/arena/interruption';

export interface RemoteMatch extends Match {
  stripNumber: number;
  refereeId?: string;
  refereeName?: string;
  startTime?: Date;
  estimatedDuration?: number;
}

export interface RemoteScoreUpdate {
  matchId: string;
  scoreA: number;
  scoreB: number;
  status: 'in_progress' | 'finished' | 'abandoned';
  winner?: 'A' | 'B';
  specialStatus?: 'abandon' | 'forfait' | 'exclusion';
  timestamp: Date;
  refereeId: string;
}

export interface RemoteReferee {
  id: string;
  name: string;
  code: string; // Code d'accès simple
  isActive: boolean;
  currentMatch?: string;
  lastActivity: Date;
}

export interface RemoteStrip {
  number: number;
  status: 'available' | 'occupied' | 'maintenance';
  currentMatch?: RemoteMatch;
  assignedReferee?: string;
}

export interface RemoteSession {
  competitionId: string;
  strips: RemoteStrip[];
  referees: RemoteReferee[];
  activeMatches: RemoteMatch[];
  isRunning: boolean;
  startTime?: Date;
  weapon?: string;
}

/**
 * Avis du serveur distant vers la fenêtre principale (`remote:websocket_message`).
 * Union discriminée par `type` : seuls les avis réellement émis sont déclarés (#2198).
 */
interface WebSocketMessageBase {
  timestamp: Date;
  sender: string;
}

export interface MatchFinishedMessage extends WebSocketMessageBase {
  type: 'match_finished';
  data: {
    matchId: string;
    scoreA: number;
    scoreB: number;
    winner: 'A' | 'B' | null;
    /** Cartons tels que reçus de la tablette : contenu non fiable, non interprété ici */
    cardsA: unknown[];
    cardsB: unknown[];
  };
}

export interface ScoreUpdateMessage extends WebSocketMessageBase {
  type: 'score_update';
  data: { matchId: string; scoreUpdate: RemoteScoreUpdate };
}

export type WebSocketMessage = MatchFinishedMessage | ScoreUpdateMessage;

// Arena management
/** Appareil de piste Cyrano relié à l'arène (#1829) : bandeau côté arbitre */
export interface ArenaCyranoLink {
  /** Protocole du pilote de la piste (source des cartons au journal) */
  protocol?: 'cyrano' | 'opp2';
  piste: string;
  mode: 'master' | 'display' | 'manual';
  online: boolean;
}

export interface Arena {
  id: string;
  name: string;
  number: number;
  currentMatch: ArenaMatch | null;
  activePoolId?: string; // dernière poule assignée (persiste après currentMatch=null)
  status: 'idle' | 'ready' | 'in_progress' | 'finished';
  startTime: Date | null;
  settings: ArenaSettings;
  password?: string;
  /** Inversion de vue (miroir de la piste) ; ne change pas les couleurs des tireurs */
  swapped?: boolean;
  /** Match en cours : gaucher (A) contre droitier → A rouge (#1439) */
  leftHanded?: boolean;
  /** Appareil de piste relié à l'arène (#1829) */
  cyrano?: ArenaCyranoLink | null;
  /** Minute de repos sur l'appareil (état P, #1829) */
  resting?: boolean;
  /** Combat interrompu (docs/adr/0105), en mémoire ; le motif ne va pas aux écrans */
  interruption?: ArenaInterruption | null;
  /** Combat interrompu : l'interruption tombe quand il change */
  interruptionMatchId?: string;
  /**
   * Poule dédoublée (docs/adr/0074 §8) : la série attend qu'un tireur sorte de piste ; l'arène
   * n'est ni libre ni au bout de sa poule (`activePoolId` = la poule)
   */
  waiting?: boolean;
}

export type DisplayTheme = 'dark' | 'light' | 'neon' | 'unicorn' | 'custom';

export type ThemeTargetType = 'arena' | 'kiosk' | 'public' | 'referee' | 'pool';

/** Variables CSS personnalisées pour un thème d'arène */
export interface CustomTheme {
  id: string;
  name: string;
  /** Section cible : arena (piste), kiosk, public, referee (tablette arbitre), pool (poule) */
  targetType: ThemeTargetType;
  /** Valeurs des variables CSS (ex: { '--bg': '#000', '--score-green': '#0f0' }) */
  variables: Record<string, string>;
  /** Mode overlay : image en fond, panneaux transparents, suppression des box-shadows */
  overlayMode?: boolean;
}

export interface ArenaSettings {
  matchDuration: number; // in seconds
  breakDuration: number; // between matches
  autoAdvance: boolean; // automatically load next match
  showPhotos?: boolean; // afficher les photos avant le combat
  cardAnnounce?: boolean; // annoncer les cartons avec raison sur les affichages
  cardCorrection?: boolean; // correction d’un carton, Sabre Laser (ADR-0104 § 8)
  theme?: DisplayTheme; // thème visuel de l'affichage distant
  customTheme?: CustomTheme; // thème personnalisé (si theme === 'custom')
  /** Thèmes par type d'écran (public, referee, pool) — indépendants du thème arena */
  screenThemes?: Partial<Record<ThemeTargetType, CustomTheme>>;
}

export interface ArenaMatch {
  id: string;
  poolId?: string; // absent pour les matchs d'élimination directe
  isTableau?: boolean; // true pour les matchs DE (élimination directe)
  /** Taille du tour du tableau (2 finale, 3 petite finale, 16, 32…) : posée à la diffusion (#2846) */
  round?: number;
  /** Numéro de la poule : posé à la diffusion (#2846) */
  poolNumber?: number;
  fencerA: Fencer;
  fencerB: Fencer;
  scoreA: number;
  scoreB: number;
  status: 'pending' | 'in_progress' | 'finished' | 'not_started' | 'ready';
  startTime: Date | null;
  endTime: Date | null;
  duration?: number; // in seconds
  /** Temps de combat réel (chrono en marche, hors repos) remonté par la tablette (#1817) */
  fightSeconds?: number;
  /**
   * Chrono affiché (secondes) au dernier `update_timer` / `pause_timer` de la tablette (#1829) :
   * persisté avec l'arène, renvoyé aux écrans qui (re)joignent après un redémarrage.
   */
  clockSeconds?: number;
  referee?: { id: string; name: string }; // Arbitre assigné au match
  /** Vainqueur, posé seulement à la fin validée et acceptée par le moteur (overlay, #2907) */
  winner?: 'A' | 'B' | null;
  /** Piste du match d'une poule dédoublée (docs/adr/0074 §8) : arène de sa série */
  strip?: number;
  /**
   * Fin validée sur l'appareil de piste (Cyrano, #1720) : présent si le match a été clos par
   * l'appareil ; `winner` force le vainqueur (égalité avec priorité, abandon, exclusion).
   */
  deviceEnd?: { winner?: 'A' | 'B'; reason?: 'priority' | 'abandon' | 'exclusion' };
  /** Salves comptées par la tablette arbitre (Sabre Laser, entraînement et Mode Club) */
  salvesA?: number;
  salvesB?: number;
  /** Dernière salve : tireur et zones saisies dans l'ordre (animation de l'écran d'arène) */
  lastSalve?: { fencer: 'A' | 'B'; zones: Array<'A' | 'B' | 'C'> };
  /** Zones du corps des touches portées par A / B (entraînement et Mode Club, docs/adr/0055) */
  corpsA?: string[];
  corpsB?: string[];
  /**
   * Carton noir donné par la tablette à la fin du match : score et retrait écrits ensemble par
   * recordScore (specialStatus exclusion, blackCard) ; l'écran relit sur journal:appended.
   */
  blackCardFencer?: 'A' | 'B';
  /**
   * Match rappelé (PREV) qui s'était terminé par un abandon ou une exclusion signalé par
   * l'appareil : tireur concerné, pour renvoyer son statut à l'appareil (#1829).
   */
  recalledOut?: { fencer: 'A' | 'B'; reason: 'abandon' | 'exclusion' };
}

/**
 * Bloc annoncé de la piste (docs/adr/0079 §9) : bloc en cours ou suivant de la dernière version
 * publiée, jamais l'heure estimée ni l'heure prévue. `start` : instant ISO.
 */
export interface ArenaAnnounced {
  kind: 'pool' | 'tableau';
  /** Poule : rang de la poule ; tableau : taille du tour (2 : finale) */
  index: number;
  start: string;
}

export interface ArenaUpdate {
  arenaId: string;
  match: ArenaMatch | null;
  /** Appareil de piste Cyrano relié à l'arène (#1829) */
  cyrano?: ArenaCyranoLink | null;
  /** Minute de repos sur l'appareil (état P, #1829) */
  resting?: boolean;
  /** Combat interrompu (docs/adr/0105) */
  interrupted?: boolean;
  scoreA?: number;
  scoreB?: number;
  time?: number;
  status: Arena['status'];
  fencerA?: Fencer;
  fencerB?: Fencer;
  timerStatus?: 'running' | 'paused' | 'reset';
  /** Mise à jour venue de l'appareil de piste (mode appareil maître, #1720) : tablettes en miroir */
  source?: 'device';
  cardsA?: string[];
  cardsB?: string[];
  /** Zones du corps des touches portées par A / B (docs/adr/0055) */
  corpsA?: string[];
  corpsB?: string[];
  suddenDeath?: boolean;
  overtimeType?: string | null;
  waitingOvertime?: boolean;
  showPhotos?: boolean; // afficher les photos avant le combat
  cardAnnounce?: boolean; // annoncer les cartons avec raison sur les affichages
  cardCorrection?: boolean; // correction d’un carton, Sabre Laser (ADR-0104 § 8)
  theme?: DisplayTheme; // thème visuel de l'affichage distant
  customTheme?: CustomTheme; // thème personnalisé (si theme === 'custom')
  /** Thèmes par type d'écran (public, referee, pool) — indépendants du thème arena */
  screenThemes?: Partial<Record<ThemeTargetType, CustomTheme>>;
  nextMatch?: ArenaMatch | null; // prochain combat (affiché quand status=finished)
  swapped?: boolean;
  /** Gaucher (A) contre droitier : A rouge, B vert (#1439) */
  leftHanded?: boolean;
  refereeFeatureEnabled?: boolean; // fonctionnalité arbitres activée
  blackCardEnabled?: boolean; // carton noir activé (paramètre compétition)
  referees?: RemoteReferee[]; // liste de tous les arbitres de la compétition
  timerDuration?: number; // durée du chrono en secondes pour ce match
  restSeconds?: number; // durée du repos entre périodes (escrime olympique, 0 = désactivé)
  modernRules?: boolean; // règles armes modernes (E/F/S, formule ou rapières) (#1118)
  /** Score limite du match en cours (0 = sans limite) : pas de carton P à limite − 1 partout (#2214) */
  scoreLimit?: number;
  /** Noir P à égalité : rangs du tableau en cours (FFE dès M15) ; null : classement initial (#2214) */
  passivityRanks?: { A: number | null; B: number | null } | null;
  /** Code court du match de tableau en cours (#2476) : F, D1, Q3, CD1, 128M1… */
  matchCode?: string;
  /** Bloc annoncé de la piste (docs/adr/0079 §9) ; null : aucune version publiée ou plus de bloc */
  announced?: ArenaAnnounced | null;
  poolComplete?: boolean; // vrai quand tous les matchs de la poule sont terminés
  completedPoolId?: string; // id de la poule terminée
  refereeSelected?: boolean; // vrai quand l'arbitre a explicitement sélectionné le match
  touchesA?: string[]; // zones touchées par le tireur A ('A'|'B'|'C') — Laser Sabre
  touchesB?: string[]; // zones touchées par le tireur B ('A'|'B'|'C') — Laser Sabre
}

export interface RefereeControl {
  startMatch: () => void;
  pauseMatch: () => void;
  addScore: (fencer: 'A' | 'B', points: number) => void;
  setScore: (scoreA: number, scoreB: number) => void;
  finishMatch: () => void;
  nextMatch: () => void;
}

export interface OrgNote {
  type: 'target_time' | 'free';
  message: string; // texte libre affiché sous le titre
  targetTime?: string; // "HH:MM" uniquement pour type target_time
  countdownPrefix?: string; // mot affiché avant l'heure (ex: "Reprise", "Début")
  createdAt: string; // ISO timestamp
}

/** Demande de signature d'un match de tableau renvoyée vers une piste */
export interface MatchSignatureRequest {
  match: {
    id: string;
    fencerA: { id: string; firstName: string; lastName: string };
    fencerB: { id: string; firstName: string; lastName: string };
  };
  scoreA: number;
  scoreB: number;
}

/** Constat du diagnostic pare-feu Windows (saisie distante) : code traduit côté renderer. */
export interface FirewallFinding {
  level: 'ok' | 'warning' | 'error';
  code: string;
  params?: Record<string, string | number>;
}

/** Résultat du diagnostic pare-feu. supported: false hors Windows (rien n'a été lu). */
export interface FirewallDiagnosis {
  supported: boolean;
  port: number;
  networkCategories: string[];
  findings: FirewallFinding[];
  /** Détail technique en cas d'échec de lecture (affiché tel quel, non traduit). */
  detail?: string;
}

/**
 * Élément de liste poussé par l'écran au serveur distant (match de poule ou de tableau, marqueur
 * de tireurs d'une poule) : forme libre, filtrée par le serveur (docs/adr/0022).
 */
export type RemoteMatchPayload = Record<string, unknown>;

/** Avis du serveur distant à l'écran (abonnement onRemoteActivity, docs/adr/0010 et 0022) */
interface RemoteActivityBase {
  /** Épreuve du serveur émetteur ; null : serveur d'entraînement */
  competitionId: string | null;
}

export type RemoteActivity = RemoteActivityBase &
  (
    | { kind: 'arena_updated'; arenaId: string; update?: Partial<ArenaUpdate> }
    | {
        kind: 'match_finished';
        matchId: string;
        scoreA: number;
        scoreB: number;
        winner?: 'A' | 'B' | null;
        poolId?: string | null;
        isTableau?: boolean;
        /** Motif de fin signalé par l'appareil de piste : le perdant porte l'abandon / l'exclusion */
        deviceReason?: 'priority' | 'abandon' | 'exclusion';
      }
    | { kind: 'checkin_updated'; person: 'fencer' | 'referee'; id: string; present: boolean }
    | { kind: 'referee_changed'; matchId: string; refereeId: string }
    | {
        kind: 'pool_signature_updated';
        poolId: string;
        signedFencerIds: string[];
        totalFencers: number;
      }
    | { kind: 'tableau_signature_updated'; matchId: string; fencerId: string }
    | {
        kind: 'score_ip_conflict';
        matchId: string;
        poolId: string;
        matchNumber: number | null;
        poolNumber: number | null;
        originalIp: string;
        originalReferee: string | null;
        attemptIp: string;
        attemptReferee: string;
        timestamp: string;
      }
    | { kind: 'org_note_changed'; note: OrgNote | null }
  );

/** Clients (écrans, tablettes) connectés au serveur distant d'une épreuve */
export interface RemoteClientsEvent<C = unknown> {
  competitionId: string | null;
  clients: C[];
}

/** Zones des touches par côté : A/B/C (ADR-0031) et zones du corps (ADR-0055) */
export interface ArenaTouchLists {
  touchesA: string[];
  touchesB: string[];
  corpsA?: string[];
  corpsB?: string[];
}
