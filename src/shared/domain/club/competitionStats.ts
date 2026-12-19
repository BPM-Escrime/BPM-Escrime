/**
 * BPM - Escrime - Mode Club (docs/adr/0100) : règles de statistiques propres aux combats de
 * compétition importés. Fonctions pures (docs/adr/0002) : filtre de source, clé du face-à-face
 * contre un adversaire hors club, pondération optionnelle du classement (coefficient injecté).
 * Licensed under GPL-3.0
 */
import { normalizeName } from './competitionImport';
import type { ClubBout, ClubBoutSource } from '../../types/club';

/** Filtre de source des statistiques : salle, compétition, ou tout (absent) */
export type BoutSourceFilter = ClubBoutSource | 'all';

export const isCompetitionBout = (b: Pick<ClubBout, 'source'>): boolean =>
  b.source === 'competition';

/** Combats de la source demandée ; « all » ou absent : tous */
export function filterBoutsBySource(
  bouts: readonly ClubBout[],
  source: BoutSourceFilter | undefined
): ClubBout[] {
  if (!source || source === 'all') return [...bouts];
  return bouts.filter(b => (isCompetitionBout(b) ? 'competition' : 'club') === source);
}

/** Préfixe des clés d'adversaire hors club (distinct d'un identifiant de membre) */
export const EXTERNAL_OPPONENT_PREFIX = 'ext:';

/**
 * Adversaire d'un membre sur un combat : membre (identifiant), ou hors club (clé `ext:` : nom et
 * club normalisés, licence d'abord quand elle est connue). Null : combat qui ne le concerne pas.
 */
export function opponentOf(
  b: ClubBout,
  memberId: string
): { id: string; name?: string; external: boolean } | null {
  const isA = b.memberAId === memberId;
  if (!isA && b.memberBId !== memberId) return null;
  const other = isA ? b.memberBId : b.memberAId;
  if (other) return { id: other, external: false };
  const o = b.opponent;
  if (!o || !o.name) return null;
  const lic = (o.license ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const key = lic
    ? `${EXTERNAL_OPPONENT_PREFIX}lic:${lic}`
    : `${EXTERNAL_OPPONENT_PREFIX}${normalizeName(o.name)}|${normalizeName(o.club ?? '')}`;
  return { id: key, name: o.name, external: true };
}

/**
 * Taux de victoires pondéré : un combat de compétition compte `weight` fois, un combat de salle une
 * fois. Sans combat : 0. Coefficient invalide ou 1 : taux ordinaire.
 */
export function weightedWinRate(
  memberId: string,
  bouts: readonly ClubBout[],
  weight: number | undefined
): number {
  const w = typeof weight === 'number' && Number.isFinite(weight) && weight > 0 ? weight : 1;
  let wins = 0;
  let total = 0;
  for (const b of bouts) {
    if (b.status !== 'finished') continue;
    if (b.memberAId !== memberId && b.memberBId !== memberId) continue;
    const c = isCompetitionBout(b) ? w : 1;
    total += c;
    if (b.winnerId === memberId) wins += c;
  }
  return total ? wins / total : 0;
}
