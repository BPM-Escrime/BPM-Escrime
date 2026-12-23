/**
 * BPM - Escrime - Types et styles de TableauView (extrait, #1599)
 * Licensed under GPL-3.0
 */
import React from 'react';
import { Fencer, PoolRanking, RefereeRole, Weapon } from '../../../shared/types';
import {
  TableauMatch,
  FinalResult,
  ConsolationBracket,
} from '../../../shared/domain/tableau/tableauTypes';
import type { PlateTableau } from '../../../shared/domain/tableau/plate';

export interface BracketMatch {
  id: string;
  round: number;
  position: number;
  fencerA: Fencer | null;
  fencerB: Fencer | null;
  scoreA: number | null;
  scoreB: number | null;
  winnerId?: string;
  isBye?: boolean;
}

export type RecordScoreOutcome = 'recorded' | 'local' | 'refused';

export interface TableauViewProps {
  ranking: PoolRanking[];
  matches: TableauMatch[];
  onMatchesChange: (matches: TableauMatch[]) => void;
  maxScore?: number;
  onComplete?: (results: FinalResult[]) => void;
  /** Exclusion avec carton noir confirmé par le DT (#1418) : le tireur perd son classement */
  onBlackCard?: (fencerId: string) => void;
  thirdPlaceMatch?: boolean;
  playAllPositions?: boolean;
  /** Dernière place tirée en « toutes les places » (docs/adr/0046) ; absente : toutes */
  placesUpTo?: number;
  arenaCount?: number;
  /** Première piste de l'intervalle (1 par défaut) */
  stripStart?: number;
  /** URL du serveur distant si la saisie distante est active : QR de piste sur la feuille (#2537) */
  remoteServerUrl?: string | null;
  onMatchArenaChange?: (
    matchId: string,
    oldArena: number | null,
    newArena: number | null,
    fencerA?: Fencer | null,
    fencerB?: Fencer | null
  ) => void;
  onMatchRefereeChange?: (matchId: string, refereeId: string | null) => void;
  /**
   * Score par la commande recordScore (#1980, ADR-0005) : « recorded » (écrit, session relue),
   * « local » (format hors moteur : saisie locale), « refused » (refus affiché)
   */
  onRecordScore?: (input: {
    matchId: string;
    scoreA: number;
    scoreB: number;
    winner?: 'A' | 'B';
  }) => Promise<RecordScoreOutcome>;
  /**
   * Tableau généré écrit par le moteur (generateTableau, docs/adr/0017) ; `matches` null : tirage
   * par le moteur, sans placement de l'écran (docs/adr/0045)
   */
  onGenerateTableau?: (
    matches: TableauMatch[] | null,
    thirdPlaceMatch: boolean,
    /** Tirage par le moteur : graine saisie, saisie manuelle, remplacement (ADR-0045) */
    draw?: TableauDrawCommandInput
  ) => Promise<RecordScoreOutcome>;
  /**
   * Le moteur tire le tableau (mode de tirage autre que strict, ou tableau au rang d'entrée,
   * docs/adr/0045) : l'écran ne place ni ne régénère, il relit l'état
   */
  engineDraw?: boolean;
  /** Tableau au rang d'entrée (sans poule) : « Classement d'entrée » au lieu d'« après poules » */
  byEntryRank?: boolean;
  /** Score annulé par clearScore (docs/adr/0017) */
  onClearScore?: (matchId: string) => Promise<RecordScoreOutcome>;
  /** Retrait d'un tireur par withdrawFencer (docs/adr/0016) : même issue que onRecordScore */
  onWithdraw?: (input: {
    fencerId: string;
    reason: 'abandon' | 'forfait' | 'exclusion';
    blackCard?: boolean;
    matchId?: string;
    side?: 'A' | 'B';
  }) => Promise<RecordScoreOutcome>;
  competitionId?: string;
  /** Étiquette catégorie + sexe de l'épreuve pour l'en-tête des feuilles, ex. « M11 F » (#2491) */
  epreuveTag?: string;
  /** Titre de l'épreuve : noms des PDF (#2601) et en-tête de l'arbre (#2602) */
  competitionTitle?: string;
  /** Groupe d'un tableau séparé (ADR-0024) : clé de l'arbre imprimé, nom des PDF */
  printGroup?: string | null;
  /** Suivi des impressions de l'épreuve (docs/adr/0064) */
  printTracking?: import('../../hooks/usePrintTracking').PrintTracking;
  /** Arme : zones de touches simulées (Sabre Laser) au remplissage automatique */
  weapon?: Weapon;
  consolationBrackets?: ConsolationBracket[];
  onConsolationBracketsChange?: (brackets: ConsolationBracket[]) => void;
  /** Consolante créée par le moteur, relue dans l'état (docs/adr/0078) ; absente : aucune */
  plate?: PlateTableau | null;
  /**
   * Arbitres d'un match d'un tableau de classement (« toutes les places »), par le moteur
   * (assignMatches `matches[].referees`, docs/adr/0084 §5) : liste complète avec les rôles,
   * jamais l'état de session
   */
  onBracketAssign?: (a: {
    matchId: string;
    referees: Array<{ refereeId: string; role: RefereeRole }>;
  }) => void;
  /** Piste ou arbitre d'un match de la consolante, par le moteur (assignMatches) */
  onPlateAssign?: (a: {
    matchId: string;
    strip?: number | null;
    refereeId?: string | null;
    /** Liste complète des arbitres du match avec leur rôle (docs/adr/0084) */
    referees?: Array<{ refereeId: string; role: RefereeRole }>;
  }) => void;
  readOnly?: boolean;
  /** Arbitres utilisés par le remplissage automatique (gestion des arbitres active) */
  autoFillReferees?: Array<{
    id: string;
    firstName: string;
    lastName: string;
    club?: string;
    status?: string;
  }>;
  /** Sabre Laser : une égalité est tranchée par V (manuel) ou tirage au sort */
  /** Égalité tranchée par V (laser, olympique, rapières) */
  tieBreakByVictory?: boolean;
}

export const TV_STYLES = {
  root: { padding: '1rem' } satisfies React.CSSProperties,
  scrollArea: {
    padding: '1rem',
    background: 'var(--tableau-bg, var(--color-surface-2))',
    borderRadius: '8px',
    maxHeight: '70vh',
    overflowY: 'auto' as const,
  } satisfies React.CSSProperties,
  pendingOrderRow: {
    marginBottom: '0.75rem',
    display: 'flex',
    justifyContent: 'flex-end' as const,
  } satisfies React.CSSProperties,
  pendingOrderBtn: {
    background: 'var(--color-border)',
    border: 'none',
    padding: '0.375rem 0.75rem',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '0.875rem',
    fontWeight: '500',
    color: 'var(--color-text)',
    display: 'flex',
    alignItems: 'center',
    gap: '0.25rem',
  } satisfies React.CSSProperties,
  summaryBox: {
    marginTop: '1rem',
    padding: '0.75rem',
    background: 'var(--color-bg)',
    borderRadius: '8px',
  } satisfies React.CSSProperties,
  summaryTitle: {
    fontSize: '0.875rem',
    fontWeight: '600',
    marginBottom: '0.5rem',
  } satisfies React.CSSProperties,
  summaryFlex: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: '0.5rem',
  } satisfies React.CSSProperties,
  summaryItemBase: {
    padding: '0.5rem 0.75rem',
    borderRadius: '4px',
    fontSize: '0.75rem',
    border: '1px solid var(--color-border)',
  } satisfies React.CSSProperties,
  pendingEmpty: {
    padding: '2rem',
    textAlign: 'center' as const,
    color: 'var(--color-text-light)',
  } satisfies React.CSSProperties,
  roundCol: {
    display: 'flex',
    flexDirection: 'column' as const,
    justifyContent: 'flex-start',
    minWidth: '200px',
  } satisfies React.CSSProperties,
  roundHeader: {
    textAlign: 'center' as const,
    fontWeight: '600',
    marginBottom: '0.5rem',
    color: 'var(--tableau-title, var(--color-text))',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.5rem',
    userSelect: 'none' as const,
    width: '100%',
    background: 'none',
    border: 'none',
    padding: 0,
    font: 'inherit',
  } satisfies React.CSSProperties,
  roundHeaderChevron: {
    fontSize: '1rem',
    fontWeight: 'bold',
    marginRight: '0.25rem',
  } satisfies React.CSSProperties,
  roundProgress: {
    fontWeight: 'normal',
    fontVariantNumeric: 'tabular-nums',
    opacity: 0.8,
  } satisfies React.CSSProperties,
  roundProgressComplete: {
    fontWeight: '600',
    fontVariantNumeric: 'tabular-nums',
    color: 'var(--color-success, #16a34a)',
  } satisfies React.CSSProperties,
  fullRoundsRow: {
    display: 'flex',
    gap: '1rem',
    overflowX: 'auto' as const,
  } satisfies React.CSSProperties,
  barragesBox: {
    marginBottom: '1rem',
    padding: '0.75rem',
    background: '#eff6ff',
    borderRadius: '8px',
    border: '1px solid #bfdbfe',
  } satisfies React.CSSProperties,
  barragesTitle: {
    fontWeight: 600,
    marginBottom: '0.5rem',
    color: '#1e40af',
  } satisfies React.CSSProperties,
  barragesFlex: {
    display: 'flex',
    gap: '0.5rem',
    flexWrap: 'wrap' as const,
  } satisfies React.CSSProperties,
} satisfies Record<string, React.CSSProperties>;

/**
 * Tirage demandé au moteur par l'écran (docs/adr/0045 amendée le 2026-11-29) : graine saisie ou
 * rejouée, saisie manuelle (`manualOrder`, exclusive de `seed`), remplacement d'un tableau joué
 */
export interface TableauDrawCommandInput {
  seed?: number;
  manualOrder?: string[];
  replace?: boolean;
}
