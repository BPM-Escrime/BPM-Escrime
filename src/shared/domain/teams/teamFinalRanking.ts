/**
 * BPM - Escrime - Classement final des équipes (ADR-0044), repris de computeTeamFinalRanking
 * (écran, PDF, exports) : même résultat. Vainqueur du tableau 1er, finaliste 2e, perdants d'un
 * tour de N rencontres classés N+1 ex æquo (3e, 5e, 9e…), départagés par le classement d'entrée
 * du tableau. Petite finale jouée (case t1-1) : son vainqueur 3e, son perdant 4e. Équipes
 * éliminées à l'issue des poules (coupe à la barre) : après celles du tableau, dans l'ordre du
 * classement de poule. « Toutes les places » (docs/adr/0046) : les places tirées sont lues dans
 * les tableaux de classement ; au-delà de `placesUpTo`, les équipes sont classées par tour, puis
 * par place d'entrée, avec des rangs distincts (FIE o.98.3, ADR-0046 amendée le 2026-11-28).
 * Sans « toutes les places », perdants ex aequo par tour, comme avant. Domaine pur.
 * Licensed under GPL-3.0
 */
import type { TeamMatchRow, TeamRow } from './team.types';
import {
  calculateTableSize,
  placeRankedTeamsInTable,
  resolveTeamTableauSlot,
} from './teamCalculations';
import { roundLosers, type TeamBracketTable, type TeamMatchesByTable } from './teamClassification';

/** Placement tiré et tableaux de classement (docs/adr/0045, 0046) */
export interface TeamFinalRankingOptions {
  /**
   * Équipes du tableau tiré par emplacement (null : exempt) ; absent : placement strict de
   * `rankedTeams` (table de placement)
   */
  placement?: readonly (string | null)[];
  /** Tableaux de classement tirés (teamClassificationTables) et leurs rencontres par table_id */
  classification?: { tables: readonly TeamBracketTable[]; matches: TeamMatchesByTable };
  /**
   * Dernière place tirée (« toutes les places » bornée, docs/adr/0046) : au-delà, rangs
   * distincts par tour puis place d'entrée (FIE o.98.3) ; absente : places du tableau (ex aequo
   * par tour sans « toutes les places »)
   */
  placesUpTo?: number;
}

export interface TeamFinalRankingRow<T extends TeamRow = TeamRow> {
  rank: number;
  team: T;
}

/**
 * Classement final. `rankedTeams` : équipes du tableau dans l'ordre d'entrée (sans tableau :
 * classement de poule) ; `eliminated` : équipes éliminées à l'issue des poules. Équipes encore
 * en lice en tête (classement provisoire). Sans tableau : ordre de poule, provisoire.
 */
export function teamFinalRanking<T extends TeamRow>(
  rankedTeams: T[],
  tableauMatches: TeamMatchRow[],
  eliminated: T[] = [],
  options: TeamFinalRankingOptions = {}
): { rows: TeamFinalRankingRow<T>[]; provisional: boolean } {
  const after = (rows: TeamFinalRankingRow<T>[]) => [
    ...rows,
    ...eliminated.map((team, i) => ({ rank: rankedTeams.length + i + 1, team })),
  ];
  if (tableauMatches.length === 0 || rankedTeams.length < 2) {
    return {
      rows: after(rankedTeams.map((team, i) => ({ rank: i + 1, team }))),
      provisional: tableauMatches.length === 0 && rankedTeams.length >= 2,
    };
  }
  const teamById = new Map(rankedTeams.map(t => [t.id, t]));
  const tableSize = options.placement?.length ?? calculateTableSize(rankedTeams.length);
  const placements = options.placement
    ? options.placement.map(id => (id && teamById.get(id)) || null)
    : placeRankedTeamsInTable(rankedTeams, tableSize);
  const matchesByKey = new Map(tableauMatches.map(m => [`${m.round}-${m.position}`, m]));
  const eliminatedAt = new Map<string, number>();
  let championId: string | null = null;

  for (let round = tableSize / 2; round >= 1; round /= 2) {
    for (let position = 0; position < round; position++) {
      const slot = resolveTeamTableauSlot(
        round,
        position,
        tableSize,
        placements,
        matchesByKey,
        teamById
      );
      if (round === 1 && slot.isBye && slot.team) championId = slot.team.id;
      const m = slot.match;
      if (!m || m.status !== 'finished' || !m.winnerId || !slot.teamA || !slot.teamB) continue;
      const loser = m.winnerId === slot.teamA.id ? slot.teamB : slot.teamA;
      eliminatedAt.set(loser.id, round);
      if (round === 1) championId = m.winnerId;
    }
  }

  // Place finale (ex aequo possible) : champion 1, perdant au tour de N rencontres N + 1
  const place = new Map<string, number>();
  if (championId) place.set(championId, 1);
  for (const [id, round] of eliminatedAt) place.set(id, round + 1);
  // Petite finale jouée : vainqueur 3e, perdant 4e
  const third = matchesByKey.get('1-1');
  if (third?.status === 'finished' && third.winnerId) {
    const loserId = third.winnerId === third.teamAId ? third.teamBId : third.teamAId;
    place.set(third.winnerId, 3);
    place.set(loserId, 4);
  }
  // Tableaux de classement (docs/adr/0046), chacun après son tableau d'origine : le plus
  // profond fait foi ; une équipe encore en lice y est classée provisoirement
  const inPlay = new Map<string, number>();
  for (const t of options.classification?.tables ?? []) {
    classify(t, options.classification!.matches, place, inPlay);
  }

  const seed = new Map(rankedTeams.map((t, i) => [t.id, i]));
  // Clé de tri : place − 1 ; encore en lice : avant la première place de son tableau de
  // classement, sinon 0.5 (tableau en cours) ou après tout (Infinity)
  const key = (t: TeamRow) => {
    const p = place.get(t.id);
    if (p !== undefined) return p - 1;
    return inPlay.get(t.id) ?? (championId ? Infinity : 0.5);
  };
  const sorted = [...rankedTeams].sort(
    (a, b) => key(a) - key(b) || (seed.get(a.id) ?? 0) - (seed.get(b.id) ?? 0)
  );
  // Au-delà de la borne (FIE o.98.3) : rang distinct, au tour puis à la place d'entrée (tri)
  const beyond = options.placesUpTo;
  const rows = sorted.map((team, i) => {
    const p = place.get(team.id);
    return { rank: p !== undefined && (beyond === undefined || p <= beyond) ? p : i + 1, team };
  });
  return { rows: after(rows), provisional: championId === null || inPlay.size > 0 };
}

/**
 * Places d'un tableau de classement : vainqueur à sa première place, finaliste à la suivante,
 * perdants d'un tour de k rencontres à première place + k (ex aequo, départagés par le rang
 * d'entrée ; leur propre tableau de classement, s'il est tiré, fait foi ensuite)
 */
function classify(
  t: TeamBracketTable,
  matches: TeamMatchesByTable,
  place: Map<string, number>,
  inPlay: Map<string, number>
): void {
  const decided = new Set<string>();
  for (let k = t.size / 2; k >= 1; k /= 2) {
    for (const id of roundLosers(t, matches, k).losers) {
      place.set(id, t.firstPlace + k);
      inPlay.delete(id);
      decided.add(id);
    }
  }
  const final = (matches.get(t.id) ?? []).find(m => m.round === 1 && m.position === 0);
  const entrants = t.placement.filter((id): id is string => !!id);
  const champion =
    final?.status === 'finished' && final.winnerId
      ? final.winnerId
      : entrants.length === 1
        ? entrants[0]
        : null;
  for (const id of entrants) {
    if (id === champion) {
      place.set(id, t.firstPlace);
      inPlay.delete(id);
    } else if (!decided.has(id)) {
      place.delete(id);
      inPlay.set(id, t.firstPlace - 1.5);
    }
  }
}
