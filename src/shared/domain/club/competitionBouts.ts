/**
 * BPM - Escrime - Mode Club (docs/adr/0100) : conversion des matchs d'une épreuve du `.bpm` en
 * combats du club. Règle pure (docs/adr/0002). Un match est retenu s'il est terminé, a un score
 * numérique et au moins un côté membre ; forfait, abandon, exclusion, annulé et match sans
 * tireur (bye) sont écartés et comptés. Les zones de touche (cible du Sabre Laser), les cartons
 * et les salves sont repris du match ; les zones du corps n'existent pas dans une épreuve.
 * Licensed under GPL-3.0
 */
import { salveCount } from '../arena/salves';
import { boutCardsString } from './boutCards';
import type { ClubBoutOpponent } from '../../types/club';

/** Winner_id d'un combat gagné par l'adversaire hors club (hors identifiants de membre) */
export const OPPONENT_WINNER = 'opponent';

/** Score d'un côté tel que gardé dans le `.bpm` */
export interface ImportScore {
  value: number | null;
  isVictory?: boolean;
  isAbstention?: boolean;
  isExclusion?: boolean;
  isForfait?: boolean;
}

/** Tireur d'un match : identité pour l'adversaire hors club */
export interface ImportSide {
  fencerId: string;
  /** Membre du club rapproché ; absent : adversaire hors club */
  memberId?: string;
  opponent: ClubBoutOpponent;
}

/** Match d'une épreuve du `.bpm`, déjà lu (aucune lecture de base ici) */
export interface ImportMatch {
  id: string;
  /** Phase : « pool » ou « tableau » (les autres sont gardées telles quelles) */
  phase: string;
  /** Tour du tableau (64, 32, 16, 8, 4, 2, 1) */
  round?: number;
  status: string;
  maxScore: number;
  scoreA: ImportScore | null;
  scoreB: ImportScore | null;
  /** Durée en secondes */
  duration?: number;
  salvesA?: number;
  salvesB?: number;
  sideA: ImportSide | null;
  sideB: ImportSide | null;
  /** Touches du match, dans l'ordre : tireur et zone A/B/C (Sabre Laser) */
  touches?: readonly { fencerId: string; zone: string }[];
  /** Cartons du match : tireur et type (white, yellow, red, black, p-yellow…) */
  cards?: readonly { fencerId: string; type: string }[];
}

/** Combat du club à écrire (le dépôt ajoute club, séance, identifiants) */
export interface ConvertedBout {
  sourceMatchId: string;
  phase: string;
  memberAId: string | null;
  memberBId: string | null;
  opponent?: ClubBoutOpponent;
  scoreA: number;
  scoreB: number;
  maxScore: number;
  winnerId: string | null;
  duration?: number;
  /** Zones de touche des membres (absent côté hors club) */
  zonesA?: string;
  zonesB?: string;
  cardsA?: string;
  cardsB?: string;
  salvesA?: number;
  salvesB?: number;
}

export type SkipReason = 'not_finished' | 'no_score' | 'forfeit' | 'bye' | 'no_member';

export interface ConversionResult {
  bout?: ConvertedBout;
  skipped?: SkipReason;
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Libellé de phase du combat : « poule » ou « tableau 16 » (tour), sinon la phase telle quelle */
export function boutPhase(m: Pick<ImportMatch, 'phase' | 'round'>): string {
  if (m.phase === 'pool') return 'pool';
  if (m.phase === 'tableau') return m.round ? `tableau:${m.round}` : 'tableau';
  return m.phase;
}

const zonesOf = (m: ImportMatch, fencerId: string): string | undefined => {
  if (!m.touches) return undefined;
  const z = m.touches
    .filter(t => t.fencerId === fencerId && (t.zone === 'A' || t.zone === 'B' || t.zone === 'C'))
    .map(t => t.zone)
    .join('');
  return z || undefined;
};

const cardsOf = (m: ImportMatch, fencerId: string): string | undefined =>
  m.cards
    ? boutCardsString(m.cards.filter(c => c.fencerId === fencerId).map(c => c.type))
    : undefined;

/** Convertit un match en combat du club, ou dit pourquoi il est écarté */
export function convertMatch(m: ImportMatch): ConversionResult {
  if (!m.sideA || !m.sideB) return { skipped: 'bye' };
  if (m.status !== 'finished') return { skipped: 'not_finished' };
  const a = m.scoreA;
  const b = m.scoreB;
  if (!a || !b) return { skipped: 'no_score' };
  if (
    a.isForfait ||
    b.isForfait ||
    a.isAbstention ||
    b.isAbstention ||
    a.isExclusion ||
    b.isExclusion
  ) {
    return { skipped: 'forfeit' };
  }
  if (!isNumber(a.value) || !isNumber(b.value)) return { skipped: 'no_score' };
  const memberA = m.sideA.memberId ?? null;
  const memberB = m.sideB.memberId ?? null;
  if (!memberA && !memberB) return { skipped: 'no_member' };
  const scoreA = Math.max(0, Math.round(a.value));
  const scoreB = Math.max(0, Math.round(b.value));
  // Vainqueur : le plus haut score ; l'adversaire hors club n'a pas d'identifiant de membre
  let winnerId: string | null = null;
  if (scoreA > scoreB) winnerId = memberA ?? OPPONENT_WINNER;
  else if (scoreB > scoreA) winnerId = memberB ?? OPPONENT_WINNER;
  const bout: ConvertedBout = {
    sourceMatchId: m.id,
    phase: boutPhase(m),
    memberAId: memberA,
    memberBId: memberB,
    opponent: !memberA ? m.sideA.opponent : !memberB ? m.sideB.opponent : undefined,
    scoreA,
    scoreB,
    maxScore: m.maxScore,
    winnerId,
    duration: isNumber(m.duration) && m.duration > 0 ? Math.round(m.duration) : undefined,
    // Zones et cartons : seulement le côté membre (les colonnes gardent le sens des ADR 0031…0094)
    zonesA: memberA ? zonesOf(m, m.sideA.fencerId) : undefined,
    zonesB: memberB ? zonesOf(m, m.sideB.fencerId) : undefined,
    cardsA: memberA ? cardsOf(m, m.sideA.fencerId) : undefined,
    cardsB: memberB ? cardsOf(m, m.sideB.fencerId) : undefined,
    salvesA: memberA ? salveCount(m.salvesA) : undefined,
    salvesB: memberB ? salveCount(m.salvesB) : undefined,
  };
  return { bout };
}

export interface ConvertedMatches {
  bouts: ConvertedBout[];
  skipped: Record<SkipReason, number>;
}

/** Convertit les matchs d'une épreuve ; compte les matchs écartés par motif */
export function convertMatches(matches: readonly ImportMatch[]): ConvertedMatches {
  const skipped: Record<SkipReason, number> = {
    not_finished: 0,
    no_score: 0,
    forfeit: 0,
    bye: 0,
    no_member: 0,
  };
  const bouts: ConvertedBout[] = [];
  for (const m of matches) {
    const r = convertMatch(m);
    if (r.bout) bouts.push(r.bout);
    else if (r.skipped) skipped[r.skipped]++;
  }
  return { bouts, skipped };
}
