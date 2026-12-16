/**
 * BPM - Escrime - Types de PoolView (extrait, #1599)
 * Licensed under GPL-3.0
 */
import type { Fencer, Pool, Referee, Weapon } from '../../../shared/types';
import type { PoolRefereePick } from './refereePicks';
import type { Arena } from '../../../shared/types/remote';

/** Poules figées par le tirage du tableau (#1996) */
export interface PoolTableauFreeze {
  /** Correction en cours sur cette poule : saisie déverrouillée, chaque score vérifié */
  correcting: boolean;
  onStartCorrection: () => void;
  onEndCorrection: () => void;
}

/** Demande d'ouverture de la saisie du prochain match (champ « Poule (P3…) ») */
export interface PoolOpenNext {
  /** Nouvelle demande à chaque valeur */
  token: number;
  /** Saisie refermée, ou impossible (poule verrouillée, aucun match en attente) */
  onDone: () => void;
}

export interface PoolViewProps {
  /** Champ « Poule (P3…) » : ouvrir la saisie du prochain match */
  openNext?: PoolOpenNext;
  pool: Pool;
  /** Tableau tiré : poule figée, correction explicite seulement (#1996) */
  tableauFreeze?: PoolTableauFreeze;
  maxScore?: number;
  weapon?: Weapon;
  /** Égalité tranchée par V (olympique, rapières, laser) — défaut : laser */
  tieBreakByVictory?: boolean;
  competitionName?: string;
  competitionId?: string;
  /** Suivi des impressions (docs/adr/0064) : pastille du bouton et feuille enregistrée */
  printTracking?: import('../../hooks/usePrintTracking').PrintTracking;
  /**
   * Début annoncé de la poule (ISO, dernière version publiée du plan de la journée) : date et
   * heure imprimées sur la feuille et comprises dans son empreinte (docs/adr/0079 §9, docs/adr/0064) ;
   * absent sans version publiée : case blanche
   */
  announcedStart?: string | null;
  /** Bouton 🖨️ : boîte commune des feuilles de poule, cette poule choisie (docs/adr/0064) ;
   *  absent = boîte de la seule poule */
  onPrintPool?: () => void;
  onScoreUpdate: (
    matchIndex: number,
    scoreA: number,
    scoreB: number,
    winnerOverride?: 'A' | 'B',
    specialStatus?: 'abandon' | 'forfait' | 'exclusion',
    priority?: 'A' | 'B',
    /** Exclusion sur carton noir (motif du rapport fédéral) */
    blackCard?: boolean
  ) => void;
  onMatchReset?: (matchIndex: number) => void;
  onMatchCancel?: (matchIndex: number) => void;
  onFencerChangePool?: (fencer: Fencer) => void;
  onFencerStatusChange?: (
    fencerId: string,
    status: 'abandon' | 'forfait' | 'exclusion',
    blackCard?: boolean
  ) => void;
  onFencerAdded?: (updatedPool: Pool) => void;
  /** Ajout d'un tireur par la commande addPoolFencer (docs/adr/0017) */
  onAddFencerByCommand?: (fencerId: string) => Promise<'recorded' | 'local' | 'refused'>;
  assignedFencerIds?: ReadonlySet<string>;
  stripRange?: { start: number; end: number };
  onStripChange?: (poolId: string, strip: number | undefined) => void;
  arenas?: Arena[];
  isRemoteActive?: boolean;
  remoteServerUrl?: string;
  /** Saisie distante active : QR de la piste de la poule sur la feuille (aperçu/impression/export) */
  stripQr?: { url?: string; strip: number; strips?: Array<{ strip: number; url?: string }> };
  /** Facteur de taille des cartes de poule (préréglage) */
  cardScale?: number;
  onMatchArenaChange?: (
    matchId: string,
    oldArena: number,
    newArena: number | null,
    fencerA?: Fencer | null,
    fencerB?: Fencer | null
  ) => void;
  /** Arbitres choisis avec leur rôle et leur piste (docs/adr/0084) : liste complète de la poule */
  onRefereeAssigned?: (poolId: string, picks: PoolRefereePick[]) => void;
  /** Arbitres de la compétition utilisés par le remplissage automatique (gestion des arbitres active) */
  autoFillReferees?: Referee[];
  /** Arbitres assignés par le remplissage automatique (matchId → arbitre) */
  onAutoFillReferees?: (assignments: Map<string, Referee>) => void;
  /** Tournoi des rapières : matchs de la vague en cours (surbrillance violette) */
  waveMatchIds?: ReadonlySet<string>;
  /** Tournoi des rapières : catégorie d'âge abrégée de l'équipe (colonne « Cat. », #1864) */
  categoryOf?: (fencer: Fencer) => string;
}

export type ViewMode = 'grid' | 'matches';
