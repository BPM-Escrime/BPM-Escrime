/**
 * BPM - Escrime - Mode Club (#1872) : membres pré-enregistrés, séances libres,
 * combats sur pistes et statistiques par période.
 * Licensed under GPL-3.0
 */
import type { Weapon } from './index';
import type { ClubWeaponCode } from '../utils/clubWeapon';

export type Laterality = 'R' | 'L';

/** Membre du club, persistant d'une saison à l'autre */
export interface ClubMember {
  id: string;
  clubId: string;
  firstName: string;
  lastName: string;
  /** Surnom affiché à côté du nom (docs/adr/0034) */
  nickname?: string;
  license?: string;
  /** 'M' | 'F' | 'X' */
  gender?: string;
  birthYear?: number;
  /** Date de naissance AAAA-MM-JJ (fixe aussi birthYear) ; catégorie d'âge calculée */
  birthDate?: string;
  /** Armes pratiquées (vide = toutes), escrime artistique comprise (« A ») */
  weapons: ClubWeaponCode[];
  laterality?: Laterality;
  category?: string;
  notes?: string;
  /** false = archivé (n'apparaît plus dans le pointage, stats conservées) */
  active: boolean;
  /** Code de la carte de club (QR `BPC1:M:<code>`), 10 hex ; régénérable si carte perdue */
  cardCode: string;
  /** Photo en data URL image (png, jpeg, webp) ; absente = initiales */
  photo?: string;
  createdAt: string;
  updatedAt: string;
}

export type ClubMemberInput = Partial<
  Omit<ClubMember, 'id' | 'clubId' | 'cardCode' | 'photo' | 'createdAt' | 'updatedAt'>
> & {
  firstName: string;
  lastName: string;
  /** null efface la photo */
  photo?: string | null;
};

/** Maître d'armes / éducateur du club : encadre les séances (pas un tireur) */
export interface ClubCoach {
  id: string;
  clubId: string;
  firstName: string;
  lastName: string;
  /** Diplôme ou fonction : Maître d'armes, Prévôt, Éducateur… */
  title?: string;
  phone?: string;
  email?: string;
  /** Armes enseignées (vide = toutes) ; « A » = escrime artistique */
  weapons: ClubWeaponCode[];
  notes?: string;
  /** Diplôme : PDF ou image en data URL (docs/adr/0103) ; chaîne vide à l'écriture : retiré */
  diploma?: string;
  /** false = archivé (n'est plus proposé sur les séances, historique conservé) */
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ClubCoachInput = Partial<
  Omit<ClubCoach, 'id' | 'clubId' | 'createdAt' | 'updatedAt'>
> & {
  firstName: string;
  lastName: string;
};

/** Club (plusieurs clubs possibles, #1872) */
export interface Club {
  id: string;
  name: string;
  logo?: string;
  stripCount: number;
  /** Arme par défaut des séances (règles de la saisie distante) : 1re arme de compétition de `weapons` */
  weapon?: ClubWeaponCode;
  /** Armes du club (codes E, F, S, L, A = escrime artistique) ; vide = non renseigné */
  weapons?: string[];
  /** Pondération des combats de compétition dans le classement du club (docs/adr/0100) ; absent : désactivée */
  competitionWeight?: number;
  createdAt: string;
  updatedAt: string;
}

/** Club vu depuis l'accueil : effectif et séances ouvertes */
export interface ClubSummary extends Club {
  membersCount: number;
  /** Date de la séance ouverte la plus récente */
  openSessionDate: string | null;
  /** Nombre de séances ouvertes (plusieurs possibles) */
  openSessionCount: number;
  /** Prêts en cours en alerte d'échéance (J-7, J-3 ou en retard), pastille de la carte */
  loanAlerts: number;
  /** Membres actifs dont l'anniversaire est à ± 3 jours (#2681), gâteau de la carte */
  birthdaysSoon: string[];
}

export interface ClubUpdate {
  name?: string;
  logo?: string | null;
  stripCount?: number;
  weapon?: ClubWeaponCode | null;
  weapons?: string[];
  /** Pondération des compétitions dans le classement (docs/adr/0100) ; null : désactivée */
  competitionWeight?: number | null;
}

/** Identité du club : en-tête des cartes de membre */
export interface ClubSettings {
  name: string;
  weapon?: ClubWeaponCode;
  weapons?: string[];
  /** Logo en data URL image (png, jpeg, webp, svg) ; absent = pas de logo */
  logo?: string;
  /** Nombre de pistes de la salle (QR des pistes, séances) ; 1 par défaut */
  stripCount: number;
}

/** planned : préparée à l'avance ; open : en cours ; closed : terminée */
/** `archived` : rangée hors des listes courantes, toujours comptée (docs/adr/0057) */
export type ClubSessionStatus = 'planned' | 'open' | 'closed' | 'archived';

/** Bilan d'une séance : ressenti global et pistes d'amélioration */
export interface ClubSessionFeedback {
  /** Note de la séance, 1 à 5 */
  rating?: number;
  wentWell?: string;
  toImprove?: string;
}

/** Remarque reçue par un tireur lors d'une séance */
export interface ClubMemberFeedback {
  sessionId: string;
  date: string;
  label?: string;
  text: string;
}

/** Exercice du plan de cours d'une séance */
export interface ClubPlanItem {
  id: string;
  title: string;
  /** Durée prévue en minutes */
  minutes: number;
  /** Consignes, matériel, variantes */
  details?: string;
  /** Coché pendant la séance */
  done?: boolean;
  /** Famille d'exercice (reprise de la bibliothèque) */
  category?: ClubExerciseCategory;
  /** Schémas / photos (data URL png, jpeg, webp ; 3 max) */
  images?: string[];
}

/** Familles d'exercices de la bibliothèque */
export type ClubExerciseCategory =
  'warmup' | 'technique' | 'tactics' | 'bouts' | 'physical' | 'cooldown' | 'other';

/** Exercice de la bibliothèque d'un club (propre au club, exportable / importable ; ADR-0085) */
export interface ClubExercise {
  id: string;
  /** Club propriétaire : la bibliothèque n'est plus partagée entre clubs */
  clubId: string;
  title: string;
  category: ClubExerciseCategory;
  minutes: number;
  details?: string;
  images: string[];
  /** Catégories d'âge visées (U9 … V4) ; vide = commun à tous */
  ageCategories: string[];
  /** Armes visées (absent ou vide = toutes armes) */
  weapons?: string[];
  createdAt: string;
  updatedAt: string;
}

export type ClubExerciseInput = Pick<ClubExercise, 'title'> &
  Partial<
    Pick<ClubExercise, 'category' | 'minutes' | 'details' | 'images' | 'ageCategories' | 'weapons'>
  >;

/** Séance d'entraînement (une date, N pistes) */
export interface ClubSession {
  id: string;
  clubId: string;
  /** Date ISO AAAA-MM-JJ */
  date: string;
  label?: string;
  /** Heure de début (HH:MM, optionnelle, ex. 20:30) */
  startTime?: string;
  /** Arme principale : première arme de compétition de `weapons` (règles de la saisie distante) */
  weapon?: ClubWeaponCode;
  /** Armes de la séance (ADR-0086) ; vide = aucune précisée */
  weapons: ClubWeaponCode[];
  stripCount: number;
  status: ClubSessionStatus;
  openedAt: string;
  closedAt?: string;
  /** Membres pointés présents */
  attendeeIds: string[];
  /** Maîtres d'armes encadrant la séance */
  coachIds: string[];
  /** Objectifs pédagogiques de la séance */
  objectives?: string;
  /** Plan de cours */
  plan: ClubPlanItem[];
  /** Notes / compte rendu du maître d'armes */
  notes?: string;
  /** Bilan de la séance */
  feedback?: ClubSessionFeedback;
  /** Remarque du maître d'armes par tireur présent (memberId → texte) */
  memberFeedback: Record<string, string>;
  /** Catégories d'âge du cours (bornes incluses, U9 … V4) ; absentes = toutes */
  ageFrom?: string;
  ageTo?: string;
  /** Série de séances récurrentes (même cours chaque semaine / tous les X jours) */
  seriesId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClubSessionInput {
  date: string;
  label?: string;
  /** Heure de début HH:MM ; null ou vide efface l'heure */
  startTime?: string | null;
  /** Maîtres d'armes de la séance (ids du club) */
  coachIds?: string[];
  /** Équivaut à `weapons: [weapon]` ; ignorée si `weapons` est donné */
  weapon?: ClubWeaponCode;
  /** Armes de la séance (ADR-0086) ; l'arme principale en est déduite */
  weapons?: ClubWeaponCode[];
  stripCount?: number;
  objectives?: string;
  plan?: ClubPlanItem[];
  notes?: string;
  feedback?: ClubSessionFeedback | null;
  /** Préparée à l'avance (statut planned), ouverte plus tard avec startSession */
  planned?: boolean;
  /** Catégories d'âge du cours ; null efface la borne */
  ageFrom?: string | null;
  ageTo?: string | null;
}

/** Répétition d'une séance préparée : tous les `everyDays` jours, `count` fois ou jusqu'à `until` */
export interface ClubRecurrence {
  everyDays: number;
  count?: number;
  until?: string;
}

/** Période du / au (AAAA-MM-JJ, bornes incluses) */
export interface ClubDateRange {
  from: string;
  until: string;
}

/** Séances automatiques sur jours d'ouverture : jours 0 (dim) … 6 (sam), une ou plusieurs périodes */
export interface ClubScheduleOptions {
  weekdays: number[];
  periods: ClubDateRange[];
}

/** Résultat d'une génération sur jours d'ouverture (dates déjà occupées ignorées) */
export interface ClubScheduleResult {
  created: ClubSession[];
  skipped: number;
}

/** Combat lancé depuis une tablette arbitre (cartes scannées) */
export type ClubIdentifyResult =
  | { ok: true; recorded: boolean; nameA: string; nameB: string }
  | {
      ok: false;
      error: 'no_session' | 'no_arena' | 'busy' | 'unknown_card' | 'same_member';
      side?: 'A' | 'B';
    };

export type ClubBoutStatus = 'pending' | 'in_progress' | 'finished' | 'cancelled';

/** Qui a saisi le score */
export type ClubEntryMode = 'referee' | 'self' | 'master';

/** Combat libre sur une piste */
/** Origine d'un combat du club (docs/adr/0100) */
export type ClubBoutSource = 'club' | 'competition';

/** Adversaire hors club d'un combat de compétition (nom libre) */
export interface ClubBoutOpponent {
  name: string;
  club?: string;
  license?: string;
}

export interface ClubBout {
  id: string;
  sessionId: string;
  /** Date de la séance (dénormalisée pour les filtres par période) */
  date: string;
  strip?: number;
  /** Membre du club du côté A / B ; null : adversaire hors club (docs/adr/0100), l'autre côté est membre */
  memberAId: string | null;
  memberBId: string | null;
  scoreA: number;
  scoreB: number;
  maxScore: number;
  /** Origine : absent = combat de salle ; « competition » = compétition importée (docs/adr/0100) */
  source?: ClubBoutSource;
  /** Compétition : identifiant stable de l'épreuve source et du match (clé d'idempotence) */
  competitionRef?: string;
  sourceMatchId?: string;
  /** Compétition : phase (poule, tableau, tour) */
  phase?: string;
  /** Côté hors club d'un combat de compétition : identité en nom libre */
  opponent?: ClubBoutOpponent;
  /** Vainqueur (égalité possible : null) */
  winnerId: string | null;
  status: ClubBoutStatus;
  entryMode: ClubEntryMode;
  weapon?: Weapon;
  startedAt?: string;
  finishedAt?: string;
  /** Durée en secondes */
  duration?: number;
  /**
   * Zones des touches portées par A / B (Sabre Laser, tablette) : une lettre A/B/C par touche,
   * dans l'ordre. Absent : zones inconnues (docs/adr/0031)
   */
  zonesA?: string;
  zonesB?: string;
  /** Zones du corps des touches portées par A / B (docs/adr/0055) ; absent : inconnues */
  corpsA?: string;
  corpsB?: string;
  /** Salves de A / B comptées par la tablette (Sabre Laser, docs/adr/0056) ; absent : non comptées */
  salvesA?: number;
  salvesB?: number;
  /** Cartons reçus par A / B, une lettre chacun (docs/adr/0094) ; absent : inconnus, '' : aucun */
  cardsA?: string;
  cardsB?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClubBoutInput {
  sessionId: string;
  memberAId: string;
  memberBId: string;
  strip?: number;
  maxScore?: number;
  entryMode?: ClubEntryMode;
  /** Arme du combat, parmi celles de la séance (défaut : arme principale, ADR-0086) */
  weapon?: Weapon;
}

export interface ClubBoutResult {
  scoreA: number;
  scoreB: number;
  /** Vainqueur explicite (touche décisive / priorité) ; sinon déduit du score */
  winnerId?: string | null;
  entryMode?: ClubEntryMode;
  duration?: number;
  /** Zones des touches portées par A / B (tablette, docs/adr/0031) ; absent : inchangées */
  zonesA?: readonly string[];
  zonesB?: readonly string[];
  /** Zones du corps des touches portées par A / B (docs/adr/0055) ; absent : inchangées */
  corpsA?: readonly string[];
  corpsB?: readonly string[];
  /** Salves de A / B (tablette, docs/adr/0056) ; absent : inchangées */
  salvesA?: number;
  salvesB?: number;
  /** Cartons reçus par A / B (tablette, docs/adr/0094) ; absent : inchangés */
  cardsA?: readonly string[];
  cardsB?: readonly string[];
}

/** Filtre des combats (bornes incluses, dates AAAA-MM-JJ) */
export interface ClubBoutFilter {
  clubId?: string;
  sessionId?: string;
  memberId?: string;
  from?: string;
  to?: string;
  weapon?: Weapon;
  /** Origine des combats : salle ou compétition importée (docs/adr/0100) ; absent : tous */
  source?: ClubBoutSource;
  /** Inclure combats non terminés (défaut : false) */
  includeUnfinished?: boolean;
}

export type ClubPeriodKind = 'day' | 'month' | 'quarter' | 'season' | 'year';

export interface ClubPeriod {
  kind: ClubPeriodKind;
  from: string;
  to: string;
  /** Libellé court : 2026-11-16, 2026-11, 2026-T4, 2026-2027, 2026 */
  key: string;
}

/** Statistiques d'un membre sur un ensemble de combats terminés */
export interface ClubMemberStats {
  memberId: string;
  bouts: number;
  victories: number;
  defeats: number;
  draws: number;
  /** Victoires / combats (0..1) */
  winRate: number;
  /** Taux pondéré des compétitions (docs/adr/0100) ; présent seulement si la pondération est active */
  weightedWinRate?: number;
  touchesScored: number;
  touchesReceived: number;
  /** TD - TR */
  indice: number;
  /** Nombre de séances distinctes avec au moins un combat */
  sessions: number;
  /** Touches portées / reçues par zone (Sabre Laser, combats dont les zones sont connues) */
  zonesScored: ClubZoneCounts;
  zonesReceived: ClubZoneCounts;
  /** Touches portées / reçues par zone du corps (docs/adr/0055), combats dont les zones sont connues */
  corpsScored: BodyZoneCounts;
  corpsReceived: BodyZoneCounts;
  /** Salves du membre (docs/adr/0056) et nombre de combats où elles sont comptées */
  salves: number;
  salveBouts: number;
  /** Durée moyenne d'un combat en secondes (0 : aucune durée connue) et nombre de combats chronométrés */
  avgDurationSeconds?: number;
  durationBouts?: number;
  /** Cartons reçus par le membre (docs/adr/0094) et nombre de combats où ils sont connus */
  cards: ClubCardCounts;
  cardBouts: number;
}

/** Cartons : B blanc, J jaune, R rouge, N noir, P passivité (docs/adr/0094) */
export type ClubCardCode = 'B' | 'J' | 'R' | 'N' | 'P';
export type ClubCardCounts = Record<ClubCardCode, number>;

/** Nombre de touches par zone (A = 1 pt, B = 3 pts, C = 5 pts) */
/** Zones du corps (docs/adr/0055) : B bras, A avant-bras, M main, J jambe, C cuisse, P pied, T tête, R tronc */
export type BodyZoneCode = 'B' | 'A' | 'M' | 'J' | 'C' | 'P' | 'T' | 'R' | 'H';
export type BodyZoneCounts = Record<BodyZoneCode, number>;

export interface ClubZoneCounts {
  A: number;
  B: number;
  C: number;
}

/** Face-à-face entre deux membres */
export interface ClubHeadToHead {
  /** Identifiant du membre, ou clé `ext:…` d'un adversaire hors club (docs/adr/0100) */
  opponentId: string;
  /** Nom de l'adversaire hors club (docs/adr/0100) */
  opponentName?: string;
  bouts: number;
  victories: number;
  defeats: number;
  draws: number;
  touchesScored: number;
  touchesReceived: number;
}

/** Fiche statistique d'un membre du club (#1872) */
export interface ClubMemberReport {
  stats: ClubMemberStats;
  headToHead: ClubHeadToHead[];
  progression: Array<{ period: ClubPeriod; stats: ClubMemberStats }>;
  /** Frise des séances et courbe de forme (absente : ancien poste) */
  timeline?: ClubMemberTimeline;
}

/** Séance tenue sur la plage, vue d'un membre (frise d'assiduité) */
export interface ClubTimelineSession {
  sessionId: string;
  date: string;
  label?: string;
  /** Pointé présent, ou au moins un combat terminé dans la séance */
  present: boolean;
  bouts: number;
  victories: number;
  defeats: number;
  draws: number;
  /** TD - TR de la séance */
  indice: number;
  /** Remarque du maître d'armes pour ce membre */
  remark?: string;
}

/** Combat terminé d'un membre, avec la forme glissante (courbe de forme) */
export interface ClubFormPoint {
  boutId: string;
  /** Combat d'une compétition importée (ADR-0100) */
  competition?: boolean;
  sessionId: string;
  date: string;
  opponentId: string;
  /** V victoire, D défaite, N égalité */
  result: 'V' | 'D' | 'N';
  touchesScored: number;
  touchesReceived: number;
  /** % de victoires sur les `window` derniers combats (0..1) */
  rollingWinRate: number;
  /** Indice moyen par combat sur les `window` derniers combats */
  rollingIndice: number;
}

/** Frise d'un membre : séances (assiduité) et combats (forme) sur la même plage */
export interface ClubMemberTimeline {
  /** Taille de la fenêtre glissante (combats) */
  window: number;
  sessions: ClubTimelineSession[];
  form: ClubFormPoint[];
}

/** Catégorie de matériel (inventaire du club) */
/** Catégorie standard (fixe) */
export type ClubItemCategoryStandard =
  | 'weapon'
  | 'blade'
  | 'mask'
  | 'jacket'
  | 'plastron'
  | 'glove'
  | 'breeches'
  | 'cable'
  | 'electric'
  | 'bag'
  | 'other';

/** Catégorie propre au club, clé `custom:<id>` (voir ClubItemCategoryDef) */
export type ClubItemCategoryCustom = `custom:${string}`;

/** Catégorie de matériel : standard ou propre au club */
export type ClubItemCategory = ClubItemCategoryStandard | ClubItemCategoryCustom;

/** Catégorie créée par le club, réutilisable dans les menus de l'inventaire */
export interface ClubItemCategoryDef {
  /** Clé d'affectation : `custom:${id}` */
  key: ClubItemCategoryCustom;
  id: string;
  clubId: string;
  name: string;
  /** Nombre de fiches rangées dans cette catégorie (calculé) */
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

/** État physique d'un matériel (à l'achat, au retour de prêt, à la réforme) */
export type ClubItemCondition = 'new' | 'good' | 'worn' | 'damaged' | 'out_of_service';

/** Ligne d'inventaire : un modèle de matériel, en `quantity` exemplaires (lot possible) */
export interface ClubItem {
  id: string;
  clubId: string;
  name: string;
  category: ClubItemCategory;
  brand?: string;
  model?: string;
  /** Numéro de série (exemplaire unique) */
  serialNumber?: string;
  weapon?: Weapon;
  size?: string;
  color?: string;
  /** Nombre d'exemplaires possédés (≥ 1) */
  quantity: number;
  /** Date d'achat AAAA-MM-JJ */
  purchaseDate?: string;
  /** Prix unitaire d'achat, en euros */
  purchasePrice?: number;
  supplier?: string;
  /** Référence de facture */
  invoiceRef?: string;
  /** Facture PDF importée (data URL application/pdf, 5 Mo max) */
  invoicePdf?: string;
  /** Photo du matériel (data URL JPEG/PNG, redimensionnée à 720 px de haut) */
  image?: string;
  /** Fin de garantie AAAA-MM-JJ */
  warrantyUntil?: string;
  condition: ClubItemCondition;
  /** Emplacement de rangement (armoire, sac, bac…) */
  location?: string;
  notes?: string;
  /** Réformé : n'est plus prêtable, reste dans l'historique */
  retired: boolean;
  /** Exemplaires actuellement prêtés (calculé) */
  lentQuantity: number;
  /** Exemplaires disponibles au prêt (calculé) */
  availableQuantity: number;
  createdAt: string;
  updatedAt: string;
}

export type ClubItemInput = Pick<ClubItem, 'name' | 'category'> &
  Partial<
    Pick<
      ClubItem,
      | 'brand'
      | 'model'
      | 'serialNumber'
      | 'weapon'
      | 'size'
      | 'color'
      | 'quantity'
      | 'purchaseDate'
      | 'purchasePrice'
      | 'supplier'
      | 'invoiceRef'
      | 'invoicePdf'
      | 'image'
      | 'warrantyUntil'
      | 'condition'
      | 'location'
      | 'notes'
      | 'retired'
    >
  >;

/** Prêt d'un matériel à un tireur du club (`returnedAt` absent = prêt en cours) */
export interface ClubLoan {
  id: string;
  clubId: string;
  itemId: string;
  itemName: string;
  /** Null si le tireur a été effacé (RGPD) alors que le matériel était encore prêté */
  memberId: string | null;
  memberName: string | null;
  quantity: number;
  /** Date et heure du prêt (ISO) */
  lentAt: string;
  /** Date de retour prévue AAAA-MM-JJ */
  dueDate?: string;
  returnedAt?: string;
  conditionOut: ClubItemCondition;
  conditionIn?: ClubItemCondition;
  notes?: string;
  /** Prêt en cours et échéance dépassée (calculé) */
  overdue: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ClubLoanInput {
  itemId: string;
  memberId: string;
  quantity?: number;
  dueDate?: string;
  /** Défaut : état actuel du matériel */
  conditionOut?: ClubItemCondition;
  notes?: string;
}

export interface ClubLoanReturn {
  /** Défaut : maintenant */
  returnedAt?: string;
  /** Si fourni, devient l'état du matériel */
  conditionIn?: ClubItemCondition;
  notes?: string;
}

export interface ClubLoanFilter {
  memberId?: string;
  itemId?: string;
  /** true = prêts en cours seulement ; false = rendus seulement */
  open?: boolean;
}

/** Marque du catalogue du club, réutilisable dans les fiches de matériel */
export interface ClubItemBrandDef {
  id: string;
  clubId: string;
  name: string;
  /** Nombre de fiches portant la marque (calculé) */
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export type ClubSyncState = 'off' | 'synced' | 'conflict' | 'error';

export interface ClubBackupEntry {
  /** Nom du fichier : identifiant pour la restauration */
  id: string;
  /** Date de création (ISO) */
  createdAt: string;
}

export interface ClubSyncStatus {
  clubId: string;
  state: ClubSyncState;
  dir: string | null;
  fileName: string | null;
  lastSync: string | null;
  error: string | null;
}

/** Club de démonstration créé par `simulateClubSeason` (#2512) : club et volumes écrits */
export interface ClubSimulationResult {
  club: Club;
  seed: number;
  members: number;
  sessions: number;
  bouts: number;
  items: number;
  loans: number;
}

// ─── Club de démonstration simulé (#2512) : plan tiré par shared/domain/clubSimulation ───

/** Arme de compétition simulée (codes de `Weapon`) */
export type ClubSimulationWeapon = 'E' | 'F' | 'S' | 'L';

export interface SimulatedMember {
  firstName: string;
  lastName: string;
  gender: 'M' | 'F';
  birthDate: string;
  laterality: 'R' | 'L';
  /** Niveau caché au début de la période (sert aux scores) */
  level: number;
  /** Progression du niveau sur toute la période */
  growth: number;
  /** Assiduité propre (probabilité de venir) */
  assiduity: number;
  /** Indice de la première séance où il vient (arrivée en cours de saison) */
  joinIndex: number;
  /** Indice de la séance à partir de laquelle il ne vient plus (abandon) ; absent : jamais */
  quitIndex?: number;
}

export interface SimulatedBout {
  /** Indices dans `members` */
  a: number;
  b: number;
  scoreA: number;
  scoreB: number;
  maxScore: number;
  strip: number;
  /** Minutes après le début de la séance */
  startMinute: number;
  /** Durée en secondes */
  duration: number;
  entryMode: 'master' | 'referee' | 'self';
  /** Zones des touches (Sabre Laser, saisie arbitre seulement) */
  zonesA?: string;
  zonesB?: string;
  /** Salves comptées par tireur (Sabre Laser seulement, tirées avec les touches) */
  salvesA?: number;
  salvesB?: number;
  /** Zones du corps des touches portées par A / B (docs/adr/0055) */
  corpsA?: string;
  corpsB?: string;
  /** Vainqueur au score (égalité : null), tiré par le domaine */
  winner: 'A' | 'B' | null;
}

export interface SimulatedSession {
  date: string;
  startTime: string;
  /** Indices des présents, dans l'ordre d'arrivée */
  attendees: number[];
  /** Minutes après le début de la séance du pointage de chaque présent (même ordre) */
  arrivalMinutes: number[];
  /** Minutes après le début de la séance de sa clôture */
  endMinute: number;
  bouts: SimulatedBout[];
  /** Bilan de la séance (note, ce qui a marché, à améliorer) ; absent : bilan non rempli */
  feedback?: ClubSessionFeedback;
  /** Remarques par tireur présent : [indice du membre, texte] */
  memberFeedback: Array<[number, string]>;
}

export interface SimulatedItem {
  name: string;
  category: ClubItemCategoryStandard;
  brand: string;
  weapon?: ClubSimulationWeapon;
  size?: string;
  quantity: number;
  purchaseDate: string;
  purchasePrice: number;
  condition: ClubItemCondition;
  location: string;
}

export interface SimulatedLoan {
  /** Indices dans `items` et `members` */
  item: number;
  member: number;
  quantity: number;
  /** Date du prêt (AAAA-MM-JJ) */
  lentOn: string;
  dueDate: string;
  /** Date de retour ; absente : prêt en cours */
  returnedOn?: string;
  conditionOut: ClubItemCondition;
  conditionIn?: ClubItemCondition;
}

// ─── Import d'une compétition (docs/adr/0100) ───────────────────────────────

/** Épreuve d'un `.bpm` importée dans le club */
export interface ClubCompetitionRef {
  /** Identifiant stable de l'épreuve source (clé d'idempotence) */
  ref: string;
  title: string;
  /** Date ISO AAAA-MM-JJ */
  date: string;
  weapon?: ClubWeaponCode;
  /** Séance fictive de l'épreuve (kind « competition ») */
  sessionId: string;
}

/** Un import = un fichier `.bpm` (empreinte SHA-256) */
export interface ClubCompetitionImport {
  id: string;
  clubId: string;
  fileName: string;
  fileHash: string;
  importedAt: string;
  competitions: ClubCompetitionRef[];
  /** Combats ajoutés, membres touchés, matchs écartés */
  bouts: number;
  members: number;
  skipped: number;
  /** Palmarès des membres pour ces épreuves (rempli par la liste des imports) */
  results?: ClubCompetitionResult[];
}

/** Palmarès : rang final d'un membre dans une épreuve importée */
export interface ClubCompetitionResult {
  id: string;
  clubId: string;
  importId: string;
  memberId: string;
  competitionRef: string;
  title: string;
  date: string;
  weapon?: ClubWeaponCode;
  category?: string;
  /** Rang final ; absent : non classé */
  rank?: number;
  participants: number;
}

/** Tireur d'une épreuve du `.bpm` et son rapprochement avec un membre (aperçu d'import) */
export interface ClubCompetitionPreviewFencer {
  /** Clé stable du tireur (licence, sinon nom et année) : clé des correspondances */
  key: string;
  /** « NOM Prénom » tel qu'affiché */
  name: string;
  firstName: string;
  lastName: string;
  license?: string;
  club?: string;
  status: 'matched' | 'ambiguous' | 'unknown';
  memberId?: string;
  by?: 'license' | 'name' | 'saved';
  candidateIds?: string[];
  /** Tireur ignoré par un choix gardé */
  ignored?: boolean;
}

/** Épreuve d'un `.bpm` vue avant l'import */
export interface ClubCompetitionPreviewItem {
  ref: string;
  title: string;
  date: string;
  weapon?: ClubWeaponCode;
  category?: string;
  isTeamEvent: boolean;
  /** Épreuve déjà importée (autre fichier ou même fichier) */
  alreadyImported: boolean;
  /** Combats retenus, dont déjà présents (non ajoutés) */
  bouts: number;
  duplicates: number;
  /** Matchs écartés : bye, non terminé, sans score, forfait / abandon, aucun membre */
  skipped: {
    bye: number;
    not_finished: number;
    no_score: number;
    forfeit: number;
    no_member: number;
  };
  /** Membres concernés (combats et palmarès) */
  memberIds: string[];
  fencers: ClubCompetitionPreviewFencer[];
}

/** Aperçu d'un `.bpm` avant l'import dans le club : rien n'est écrit */
export interface ClubCompetitionPreview {
  fileHash: string;
  /** Ce fichier exact a déjà été importé */
  alreadyImported: boolean;
  competitions: ClubCompetitionPreviewItem[];
}

/** Compte rendu d'un import de compétition */
export interface ClubCompetitionImportReport {
  import: ClubCompetitionImport;
  /** Combats déjà présents (ré-import), non ajoutés */
  duplicates: number;
  /** Ce fichier exact avait déjà été importé : rien n'est écrit */
  alreadyImported: boolean;
}
