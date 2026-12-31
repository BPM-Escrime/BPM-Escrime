/**
 * BPM - Escrime - Journée multi-épreuves (#1714) : épreuves d'une même salle
 * regroupées, pistes de la salle et groupe d'arbitres partagé.
 * Licensed under GPL-3.0
 */
import type { Weapon } from './index';

/** Journée : regroupe plusieurs épreuves qui partagent salle, pistes et arbitres */
export interface EventDay {
  id: string;
  name: string;
  /** Date ISO (AAAA-MM-JJ) */
  date: string;
  /** Nombre de pistes de la salle */
  stripCount: number;
  /** Salle de la journée (#1880) ; null = aucune salle déclarée */
  venueId?: string | null;
  /** Épreuves rattachées */
  competitionIds: string[];
  /** Parmi elles, les épreuves réparties commencées une journée précédente (docs/adr/0119) */
  continuedIds?: string[];
  createdAt: string;
  updatedAt: string;
}

/** Arbitre du groupe de la journée, avec ses armes d'arbitrage */
export interface DayReferee {
  id: string;
  eventDayId: string;
  firstName: string;
  lastName: string;
  club?: string;
  license?: string;
  category?: string;
  /** Armes d'arbitrage ; vide = toutes armes */
  weapons: Weapon[];
  /** Pointage unique de la journée (docs/adr/0112) ; null : chaque épreuve pointe */
  present?: boolean | null;
  /** Épreuves choisies pour cet arbitre ; null : toutes (docs/adr/0112) */
  competitionIds?: string[] | null;
  createdAt: string;
  updatedAt: string;
}

export type DayRefereeInput = Partial<
  Pick<DayReferee, 'firstName' | 'lastName' | 'club' | 'license' | 'category' | 'weapons'>
>;

/** Ressource d'une fenêtre d'indisponibilité (docs/adr/0068) */
export type DayUnavailabilityResource = 'referee' | 'strip';

/** Motif d'une fenêtre : arrivée, départ, pause (arbitre) ; échauffement, cérémonie, réservation (piste) */
export type DayUnavailabilityReason =
  | 'arrival'
  | 'departure'
  | 'break'
  | 'warmup'
  | 'ceremony'
  | 'reserved'
  | 'other'
  /** Arbitre qui tire : calculée à la lecture, jamais écrite (docs/adr/0071 §4) */
  | 'fencing';

/** Fenêtre d'indisponibilité [début, fin[ d'un arbitre du groupe ou d'une piste de la salle (docs/adr/0068) */
export interface DayUnavailability {
  id: string;
  eventDayId: string;
  resource: DayUnavailabilityResource;
  /** Arbitre du groupe (resource = 'referee') */
  dayRefereeId: string | null;
  /** Piste de la salle (resource = 'strip') */
  strip: number | null;
  /** Instant ISO ; null = depuis l'ouverture */
  start: string | null;
  /** Instant ISO ; null = jusqu'à nouvel ordre */
  end: string | null;
  reason: DayUnavailabilityReason;
  createdAt: string;
  updatedAt: string;
}

/** Occupation d'un arbitre de la journée (poule non terminée ou match de tableau en cours) */
export interface DayRefereeAssignment {
  dayRefereeId: string;
  competitionId: string;
  competitionTitle: string;
  /** Arbitre de l'épreuve (table referees) */
  refereeId: string;
  kind: 'pool' | 'match';
  /** Numéro de poule ou de match */
  number: number;
  strip: number | null;
}

export interface DayRefereeStatus {
  dayRefereeId: string;
  state: 'free' | 'busy';
  assignments: DayRefereeAssignment[];
}

export type DayConflictKind = 'multi_competition' | 'multi_strip' | 'weapon';

export interface DayRefereeConflict {
  dayRefereeId: string;
  kind: DayConflictKind;
  assignments: DayRefereeAssignment[];
}

export interface DaySyncResult {
  added: number;
  updated: number;
  /** Arbitres des épreuves ajoutés à la journée (#1872) */
  imported?: number;
}

/** Occupation d'une piste de la salle sur toute la journée */
export interface DayStripStatus {
  strip: number;
  /** Libre si aucune épreuve n'est en cours sur cette piste */
  free: boolean;
  competitionId: string | null;
  competitionTitle: string | null;
  /** 'pool' pour une poule en cours, 'match' pour un match de tableau en cours */
  kind: 'pool' | 'match' | null;
  number: number | null;
}

/**
 * Réservation d'une piste de la salle (#1878) : épreuves et phases autorisées.
 * Par défaut tout est autorisé (`competitions` null, poules et tableau, sans limite).
 */
export interface StripRule {
  /** Épreuves autorisées ; null = toutes */
  competitions: string[] | null;
  pools: boolean;
  tableau: boolean;
  /** Tableau : seulement les tableaux de N et moins (8 = « tableau de 8 et finales ») ; null = tous */
  tableauMax: number | null;
}

/** Travail d'une épreuve qui attend une piste, proposé pour une piste libérée (#1878) */
export interface StripCandidate {
  /** Clé stable : `pool:<id>` ou `match:<id>` (préfixée par l'épreuve) */
  key: string;
  competitionId: string;
  competitionTitle: string;
  kind: 'pool' | 'match';
  /** Poule : numéro ; match : n° du match dans le tableau */
  number: number | null;
  /** Taille du tableau (match de tableau) */
  tableauSize: number | null;
  /** Tireurs (match de tableau) */
  fencers: string | null;
  /** Piste où le travail attend en file ; null = sans piste */
  fromStrip: number | null;
}

/** Piste de la salle en temps réel (serveurs distants des épreuves), avec réservation et propositions */
export interface DayStripLive {
  strip: number;
  /** Épreuve dont la piste porte une affectation en cours ; null = libre */
  competitionId: string | null;
  competitionTitle: string | null;
  rule: StripRule;
  /** Travail autorisé sur cette piste, si elle est libre */
  candidates: StripCandidate[];
}

export interface DayStripBoard {
  /** false : aucune épreuve de la journée n'a de saisie distante ouverte */
  live: boolean;
  autoAssign: boolean;
  strips: DayStripLive[];
}

/** Statut commun des arbitres de la journée et conflits (getEventDayOverview) */
export interface EventDayOverview {
  statuses: DayRefereeStatus[];
  conflicts: DayRefereeConflict[];
}

/** Arène d'une épreuve de la journée, vue par l'onglet Salle (docs/adr/0067) */
export interface DayLiveArena {
  competitionId: string;
  /** Piste (numéro de l'arène) */
  strip: number;
  status: 'idle' | 'ready' | 'in_progress' | 'finished';
  /** Match chargé ; null : aucun */
  matchId: string | null;
  /** Au moins une touche saisie sur le match chargé */
  touched: boolean;
}

/** Motif de la pastille rouge (docs/adr/0067 §4) */
export interface DayTimelineBlock {
  kind: 'phase_settled' | 'strip_idle' | 'match_waiting';
  /** Début de l'attente (ISO) */
  since: string;
  strip?: number;
}

/** Une épreuve dans l'onglet Salle */
export interface DayTimelineRow {
  competitionId: string;
  title: string;
  weapon: string;
  gender: string;
  category: string;
  phase: {
    kind: 'not_started' | 'check_in' | 'pools' | 'tableau' | 'placement' | 'finished';
    round?: number;
    tableauSize?: number;
  };
  matchesEntered: number | null;
  matchesTotal: number | null;
  /** Horaire annoncé "HH:MM" (début, sinon scratch, sinon appel) ; null : aucun */
  announcedStart: string | null;
  /** Fin estimée (ISO) par le planificateur de journée ; null : aucune */
  estimatedEnd: string | null;
  /** Fin annoncée (ISO) par le plan publié (docs/adr/0079) ; null : aucun plan, ou épreuve absente */
  announcedEnd: string | null;
  /** Fin estimée − fin annoncée, en minutes ; null sans fin annoncée ou estimée */
  lateMinutes: number | null;
  /**
   * finished ; blocked (rouge) ; late (orange) et on_time (bleu) d'un plan publié ; unscheduled
   * (gris, sans plan publié). Jamais vert
   */
  status: 'finished' | 'blocked' | 'late' | 'on_time' | 'unscheduled';
  blocks: DayTimelineBlock[];
}

/** Bloc du plan : une poule (une piste) ou un tour de tableau (1 à N pistes) ; docs/adr/0069 */
export interface DayPlanBlock {
  /** `<épreuve>:pool:<n>` ou `<épreuve>:T<taille>` */
  id: string;
  competitionId: string;
  kind: 'pool' | 'tableau';
  /** Numéro de poule, ou taille du tour de tableau (2 = finale) */
  index: number;
  /** Matchs réels du bloc (exempts exclus) */
  matches: number;
  /** Pistes ; vide pour un tour de tableau commencé dont les pistes ne sont pas connues */
  strips: number[];
  start: string;
  end: string;
  /** Bloc commencé (figé), sinon à venir */
  fixed: boolean;
  /** Bloc déplacé par le DT ou l'agent (docs/adr/0079 §4) */
  pinned: boolean;
  /** Début et fin annoncés par le plan publié (ISO) ; null : non publié */
  announcedStart: string | null;
  announcedEnd: string | null;
  /** Retard (minutes) : sur le début pour un bloc à venir, sur la fin pour un bloc commencé */
  lateMinutes: number | null;
}

/** Heures prévues d'une épreuve (ISO ou null) */
export interface DayPlanEvent {
  competitionId: string;
  start: string | null;
  poolsEnd: string | null;
  tableauStart: string | null;
  /** Début de la finale */
  finalAt: string | null;
  end: string | null;
}

export type DayPlanAlert =
  | {
      type: 'referees_short';
      competitionId: string;
      blockId: string;
      weapon: string;
      /** Pistes voulues / arbitres libres de l'arme */
      needed: number;
      available: number;
      from: string;
      to: string;
    }
  | { type: 'no_strip'; competitionId: string; blockId: string }
  /** Bloc déplacé placé plus tard que demandé (docs/adr/0079 §4) */
  | {
      type: 'pin_shifted';
      competitionId: string;
      blockId: string;
      /** Début demandé et début obtenu (ISO) */
      requested: string;
      start: string;
      cause: 'strip_busy' | 'strip_closed' | 'rest' | 'past';
    }
  /** Tireur commun à deux épreuves, créneaux qui se chevauchent (docs/adr/0071 §3) */
  | {
      type: 'fencer_overlap';
      /** Première épreuve des deux */
      competitionId: string;
      otherCompetitionId: string;
      blockId: string;
      otherBlockId: string;
      /** « T. Roux » */
      name: string;
      /** Deux créneaux de poule ; sinon un créneau de tableau (qualification incertaine) */
      certain: boolean;
      at: string;
    }
  /** Arbitre qui tire dans une épreuve de la journée (docs/adr/0071 §4) */
  | {
      type: 'referee_fencing';
      /** Épreuve où il tire */
      competitionId: string;
      blockId: string;
      name: string;
      /** Poule : retiré de l'arbitrage ; tableau : alerte souple */
      certain: boolean;
      /** Début de son créneau de tireur */
      at: string;
    };

/** Charge des arbitres d'une arme sur un créneau (docs/adr/0069 §3) */
export interface DayRefereeLoad {
  weapon: string;
  from: string;
  to: string;
  needed: number;
  /** null : arme sans arbitre déclaré (pas de limite) */
  available: number | null;
}

/** Fenêtre d'indisponibilité d'une piste servie avec le plan (instants ISO ; null = ouvert) */
export interface DayPlanStripWindow {
  id: string;
  strip: number;
  start: string | null;
  end: string | null;
  reason: DayUnavailabilityReason;
}

/** Plan de la journée : vue Plan de l'onglet Salle (docs/adr/0069 §2) */
export interface DayTimelinePlan {
  /** Repos entre deux tours d'une épreuve (réglage du poste `dayRestMinutes`) */
  restMinutes: number;
  /** Pistes de la journée (lignes du Gantt) */
  stripCount: number;
  /** Fenêtres d'indisponibilité des pistes (docs/adr/0068), grisées sur le Gantt */
  stripWindows: DayPlanStripWindow[];
  blocks: DayPlanBlock[];
  events: DayPlanEvent[];
  alerts: DayPlanAlert[];
  refereeLoad: DayRefereeLoad[];
}

/** Bloc d'une version publiée du plan (docs/adr/0079 §1) : instants ISO */
export interface PublishedDayPlanBlock {
  id: string;
  competitionId: string;
  kind: 'pool' | 'tableau';
  index: number;
  strips: number[];
  start: string;
  end: string;
}

/** Version publiée du plan de la journée (docs/adr/0079), jamais modifiée */
export interface PublishedDayPlan {
  dayId: string;
  version: number;
  publishedAt: string;
  /** Compte qui a publié ; null : poste local */
  publishedBy: string | null;
  blocks: PublishedDayPlanBlock[];
  events: DayPlanEvent[];
}

/**
 * Horaire annoncé d'une épreuve (docs/adr/0079 §3, §9) : ce que la dernière version publiée
 * annonce pour elle. Servi au poste client, aux comptes et au réseau : ni auteur ni nom.
 */
export interface AnnouncedSchedule {
  competitionId: string;
  version: number;
  publishedAt: string;
  /** Blocs de l'épreuve (poules, tours du tableau), dans l'ordre de leur début */
  blocks: Array<Omit<PublishedDayPlanBlock, 'competitionId'>>;
  /** Début, fin des poules, début du tableau, finale, fin ; null : épreuve absente de la version */
  event: Omit<DayPlanEvent, 'competitionId'> | null;
}

/** Convocation déplacée : bloc de la version précédente dont le début ou les pistes changent */
export interface DayPlanMove {
  blockId: string;
  competitionId: string;
  kind: 'pool' | 'tableau';
  index: number;
  before: { start: string; strips: number[] };
  after: { start: string; strips: number[] };
  /** Convocation avancée */
  advanced: boolean;
}

/** Version publiée, sans son plan (listDayPlanVersions) */
export interface DayPlanVersionInfo {
  version: number;
  publishedAt: string;
  publishedBy: string | null;
  /** Convocations déplacées par rapport à la version précédente */
  moves: DayPlanMove[];
}

/** Bloc déplacé du brouillon (docs/adr/0079 §4) : pistes imposées, début au plus tôt (ISO) */
export interface DayPlanPin {
  blockId: string;
  strips: number[];
  start: string;
}

/** Heure prévue de chaque match d'une épreuve (getMatchSchedule, docs/adr/0070) */
export interface MatchSchedule {
  /** Journée de l'épreuve ; null : hors journée, aucune heure */
  dayId: string | null;
  /** Heure de calcul (ISO) */
  now: string;
  /** Identifiant de match → heure prévue (ISO) ; match réglé, en cours ou sans bloc : absent */
  matches: Record<string, string>;
}

/** État temporel d'une journée : onglet Salle (getDayTimeline, docs/adr/0067) */
/** État d'un arbitre de la journée (vue « Ressources », docs/adr/0111) */
export type DayResourceRefereeState = 'free' | 'busy' | 'break' | 'absent' | 'fencing';

export interface DayResourceReferee {
  /** Arbitre du groupe de la journée */
  id: string;
  /** Nom court (« T. Roux ») */
  name: string;
  club?: string;
  /** Vide = toutes armes */
  weapons: Weapon[];
  state: DayResourceRefereeState;
  assignments: Array<Omit<DayRefereeAssignment, 'dayRefereeId' | 'refereeId'>>;
  /** Matchs terminés de la journée où il était principal */
  matchesRefereed: number;
  lastMatchEnd: string | null;
}

/** Rencontre d'une piste sans arbitre principal, à confier par `assignReferee` */
export interface DayResourceTarget {
  competitionId: string;
  poolNumber?: number;
  matchId?: string;
  /** Poule dédoublée : piste à passer à `assignReferee` */
  splitStrip?: number;
  /** Arbitres libres, rattachés à l'épreuve et de la bonne arme */
  candidates: Array<{ refereeId: string; name: string }>;
}

export interface DayResourceStrip {
  strip: number;
  state: 'free' | 'busy' | 'out_of_service';
  competitionId: string | null;
  competitionTitle: string | null;
  kind: 'pool' | 'match' | null;
  number: number | null;
  target: DayResourceTarget | null;
}

export interface DayResources {
  referees: DayResourceReferee[];
  strips: DayResourceStrip[];
}

export interface DayTimeline {
  day: { id: string; name: string; date: string; venueId?: string | null };
  /** Heure de calcul (ISO) */
  now: string;
  /** Réglages du poste : pastille rouge activée, seuil en minutes */
  blockedAlert: boolean;
  blockedMinutes: number;
  /** Dernière version publiée du plan (docs/adr/0079) ; null : aucune */
  publishedVersion: number | null;
  competitions: DayTimelineRow[];
  /** Plan de la journée, même appel du planificateur que `estimatedEnd` (docs/adr/0069) */
  plan: DayTimelinePlan;
  /** Arbitres et pistes à l'instant `now` (docs/adr/0111) */
  resources: DayResources;
}

/** Résultat de l'affectation commune des arbitres (docs/adr/0114) */
export interface EventDayRefereesResult {
  dryRun: boolean;
  competitions: Array<{
    competitionId: string;
    title: string;
    assignments: Array<{
      poolNumber: number;
      referee: string;
      refereeId: string;
      role: string;
      strip: number;
    }>;
    unassigned: Array<{
      poolNumber: number;
      conflicts: Array<{ referee: string; refereeId: string; reasons: string[] }>;
    }>;
    warnings: string[];
  }>;
  /** Épreuves cochées sans poules ou sans arbitre pointé */
  skipped: Array<{ competitionId: string; reason: string }>;
}

/** Journée suivante d'une épreuve : premier tour joué, heure de reprise (HH:MM) au plus tôt */
export interface DaySplit {
  eventDayId: string;
  fromRound: string;
  scratchAt: string | null;
}
