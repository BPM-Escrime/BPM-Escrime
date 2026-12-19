/**
 * BPM - Escrime - Mode Club (#1872) : périodes (séance, mois, trimestre,
 * saison sportive septembre → août) et statistiques des membres. Fonctions pures.
 * Licensed under GPL-3.0
 */
import { addBodyZones, emptyBodyZoneCounts } from '../domain/club/bodyZones';
import { addCards, emptyCardCounts } from '../domain/club/boutCards';
import { isCompetitionBout, opponentOf, weightedWinRate } from '../domain/club/competitionStats';
import type {
  ClubBout,
  ClubHeadToHead,
  ClubMemberStats,
  ClubPeriod,
  ClubPeriodKind,
  ClubZoneCounts,
} from '../types/club';

/** Premier mois de la saison sportive (septembre) */
export const SEASON_START_MONTH = 9;

const pad = (n: number): string => String(n).padStart(2, '0');
const lastDay = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Date AAAA-MM-JJ du jour local de `d` (fuseau du poste, pas UTC) — docs/adr/0057 */
export function localIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** AAAA-MM-JJ valide ? */
export function isIsoDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= lastDay(y, m);
}

/** Période contenant la date (AAAA-MM-JJ) */
export function periodOf(date: string, kind: ClubPeriodKind): ClubPeriod {
  if (!isIsoDate(date)) throw new Error(`Date invalide : ${date}`);
  const [y, m] = date.split('-').map(Number);
  switch (kind) {
    case 'day':
      return { kind, from: date, to: date, key: date };
    case 'month':
      return {
        kind,
        from: `${y}-${pad(m)}-01`,
        to: `${y}-${pad(m)}-${pad(lastDay(y, m))}`,
        key: `${y}-${pad(m)}`,
      };
    case 'quarter': {
      const q = Math.floor((m - 1) / 3) + 1;
      const end = q * 3;
      return {
        kind,
        from: `${y}-${pad(end - 2)}-01`,
        to: `${y}-${pad(end)}-${pad(lastDay(y, end))}`,
        key: `${y}-T${q}`,
      };
    }
    case 'season': {
      const start = m >= SEASON_START_MONTH ? y : y - 1;
      return {
        kind,
        from: `${start}-${pad(SEASON_START_MONTH)}-01`,
        to: `${start + 1}-${pad(SEASON_START_MONTH - 1)}-${pad(lastDay(start + 1, SEASON_START_MONTH - 1))}`,
        key: `${start}-${start + 1}`,
      };
    }
    case 'year':
      return { kind, from: `${y}-01-01`, to: `${y}-12-31`, key: String(y) };
  }
}

const finished = (b: ClubBout): boolean => b.status === 'finished';

/** Ajoute les zones d'un combat (« ABAC ») aux comptes ; autres lettres ignorées */
function addZones(counts: ClubZoneCounts, zones: string | undefined): void {
  for (const z of zones ?? '') if (z === 'A' || z === 'B' || z === 'C') counts[z]++;
}

/** Statistiques d'un membre sur les combats terminés fournis */
export function computeMemberStats(memberId: string, bouts: readonly ClubBout[]): ClubMemberStats {
  const s: ClubMemberStats = {
    memberId,
    bouts: 0,
    victories: 0,
    defeats: 0,
    draws: 0,
    winRate: 0,
    touchesScored: 0,
    touchesReceived: 0,
    indice: 0,
    sessions: 0,
    zonesScored: { A: 0, B: 0, C: 0 },
    zonesReceived: { A: 0, B: 0, C: 0 },
    corpsScored: emptyBodyZoneCounts(),
    corpsReceived: emptyBodyZoneCounts(),
    salves: 0,
    salveBouts: 0,
    cards: emptyCardCounts(),
    cardBouts: 0,
    avgDurationSeconds: 0,
    durationBouts: 0,
  };
  let totalDuration = 0;
  const sessions = new Set<string>();
  for (const b of bouts) {
    if (!finished(b)) continue;
    const isA = b.memberAId === memberId;
    if (!isA && b.memberBId !== memberId) continue;
    s.bouts++;
    s.touchesScored += isA ? b.scoreA : b.scoreB;
    s.touchesReceived += isA ? b.scoreB : b.scoreA;
    addZones(s.zonesScored, isA ? b.zonesA : b.zonesB);
    addZones(s.zonesReceived, isA ? b.zonesB : b.zonesA);
    addBodyZones(s.corpsScored, isA ? b.corpsA : b.corpsB);
    addBodyZones(s.corpsReceived, isA ? b.corpsB : b.corpsA);
    // Salves (docs/adr/0056) : combats où la tablette les a comptées
    const salves = isA ? b.salvesA : b.salvesB;
    if (salves !== undefined) {
      s.salves += salves;
      s.salveBouts++;
    }
    // Cartons (docs/adr/0094) : combats où la tablette les a relevés
    const cards = isA ? b.cardsA : b.cardsB;
    if (cards !== undefined) {
      addCards(s.cards, cards);
      s.cardBouts++;
    }
    if (b.duration !== undefined && b.duration > 0) {
      totalDuration += b.duration;
      s.durationBouts = (s.durationBouts ?? 0) + 1;
    }
    if (b.winnerId === memberId) s.victories++;
    else if (b.winnerId) s.defeats++;
    else s.draws++;
    // Séances : les séances fictives des compétitions importées n'en sont pas (docs/adr/0100)
    if (!isCompetitionBout(b)) sessions.add(b.sessionId);
  }
  s.indice = s.touchesScored - s.touchesReceived;
  s.winRate = s.bouts ? s.victories / s.bouts : 0;
  s.sessions = sessions.size;
  s.avgDurationSeconds = s.durationBouts ? Math.round(totalDuration / s.durationBouts) : 0;
  return s;
}

/** Classement du club : % victoires, puis indice, puis TD */
export function computeLeaderboard(
  bouts: readonly ClubBout[],
  options: { competitionWeight?: number } = {}
): ClubMemberStats[] {
  const ids = new Set<string>();
  for (const b of bouts) {
    if (!finished(b)) continue;
    if (b.memberAId) ids.add(b.memberAId);
    if (b.memberBId) ids.add(b.memberBId);
  }
  return [...ids]
    .map(id => {
      const s = computeMemberStats(id, bouts);
      // Pondération optionnelle des compétitions (docs/adr/0100) : tri sur le taux pondéré
      if (options.competitionWeight && bouts.some(isCompetitionBout)) {
        s.weightedWinRate = weightedWinRate(id, bouts, options.competitionWeight);
      }
      return s;
    })
    .sort(
      (a, b) =>
        (b.weightedWinRate ?? b.winRate) - (a.weightedWinRate ?? a.winRate) ||
        b.indice - a.indice ||
        b.touchesScored - a.touchesScored ||
        a.memberId.localeCompare(b.memberId)
    );
}

/** Bilan d'un membre contre chacun de ses adversaires (plus fréquent d'abord) */
export function computeHeadToHead(memberId: string, bouts: readonly ClubBout[]): ClubHeadToHead[] {
  const map = new Map<string, ClubHeadToHead>();
  for (const b of bouts) {
    if (!finished(b)) continue;
    const opp = opponentOf(b, memberId);
    if (!opp) continue;
    const isA = b.memberAId === memberId;
    const opponentId = opp.id;
    const h = map.get(opponentId) ?? {
      opponentId,
      ...(opp.name ? { opponentName: opp.name } : {}),
      bouts: 0,
      victories: 0,
      defeats: 0,
      draws: 0,
      touchesScored: 0,
      touchesReceived: 0,
    };
    h.bouts++;
    h.touchesScored += isA ? b.scoreA : b.scoreB;
    h.touchesReceived += isA ? b.scoreB : b.scoreA;
    if (b.winnerId === memberId) h.victories++;
    else if (b.winnerId) h.defeats++;
    else h.draws++;
    map.set(opponentId, h);
  }
  return [...map.values()].sort(
    (a, b) => b.bouts - a.bouts || a.opponentId.localeCompare(b.opponentId)
  );
}

/** Progression d'un membre : statistiques par période, chronologiques */
export function statsByPeriod(
  memberId: string,
  bouts: readonly ClubBout[],
  kind: ClubPeriodKind
): Array<{ period: ClubPeriod; stats: ClubMemberStats }> {
  const groups = new Map<string, { period: ClubPeriod; bouts: ClubBout[] }>();
  for (const b of bouts) {
    if (!finished(b) || (b.memberAId !== memberId && b.memberBId !== memberId)) continue;
    if (!isIsoDate(b.date)) continue;
    const period = periodOf(b.date, kind);
    const g = groups.get(period.key) ?? { period, bouts: [] };
    g.bouts.push(b);
    groups.set(period.key, g);
  }
  return [...groups.values()]
    .sort((a, b) => a.period.from.localeCompare(b.period.from))
    .map(g => ({ period: g.period, stats: computeMemberStats(memberId, g.bouts) }));
}

/** Vainqueur déduit du score (égalité → null) */
export function winnerFromScore(
  memberAId: string | null,
  memberBId: string | null,
  scoreA: number,
  scoreB: number
): string | null {
  if (scoreA > scoreB) return memberAId;
  if (scoreB > scoreA) return memberBId;
  return null;
}
