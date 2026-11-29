/**
 * BPM - Escrime - Tableaux de classement d'équipes, « toutes les places » (docs/adr/0046)
 * Règle de l'individuel : les perdants d'un tour de k rencontres (k ≥ 2) jouent les places
 * k + 1 à 2k (comptées depuis la première place du tableau) dans un tableau de taille k, qui a
 * lui-même ses tableaux de classement, jusqu'à la dernière place ou jusqu'à `placesUpTo`. Un
 * tableau de classement est placé au rang d'entrée de ses équipes (tête de série 1 contre la
 * dernière, table de placement) dès que le tour d'origine est fini ; un exempt avance sans
 * rencontre, comme au tableau principal. Le tableau principal garde sa petite finale (case
 * t1-1). Identifiants déterministes (ADR-0017) : `<épreuve>-c<première place>`, rencontre
 * `<épreuve>-c<première place>-t<tour>-<position>`. Pur : ni heure ni hasard.
 * Licensed under GPL-3.0
 */
import type { Weapon } from '../../types';
import type { TeamMatchRow, TeamRow } from './team.types';
import { generateSeedingChart } from '../../utils/tableCalculations';
import { resolveTeamTableauSlot } from './teamCalculations';
import { teamTableauMatchId } from './relay';
import {
  planTeamTableauMatches,
  THIRD_PLACE_SLOT,
  type TeamTableauMatchPlan,
  type TeamTableauMatchState,
  type TeamTableauOptions,
  type TeamTableauPlan,
} from './teamTableau';

/** table_id d'un tableau de classement : `<épreuve>-c<première place>` */
export const classificationTableId = (competitionId: string, firstPlace: number) =>
  `${competitionId}-c${firstPlace}`;

/** Rencontre d'un tableau de classement : `<épreuve>-c<première place>-t<tour>-<position>` */
export const classificationMatchId = (
  competitionId: string,
  firstPlace: number,
  round: number,
  position: number
) => teamTableauMatchId(classificationTableId(competitionId, firstPlace), round, position);

/**
 * Tableau d'un tableau d'équipes : le principal (table_id = épreuve, `source` null) ou un
 * tableau de classement
 */
export interface TeamBracketTable {
  /** table_id des rencontres */
  id: string;
  firstPlace: number;
  /** Taille : deux fois le nombre de rencontres du premier tour */
  size: number;
  /** Équipes par emplacement (null : exempt) */
  placement: (string | null)[];
  /** Tableau d'origine et tour (nombre de rencontres) dont il reçoit les perdants */
  source: { tableId: string; round: number } | null;
}

/** Rencontre rangée d'un tableau : case, équipes, statut, vainqueur */
export type TeamBracketMatchState = TeamTableauMatchState & { teamAId: string; teamBId: string };

/** Rencontres rangées par table_id */
export type TeamMatchesByTable = ReadonlyMap<string, readonly TeamBracketMatchState[]>;

/** Rencontre à créer, avec son tableau (null : tableau principal, événement sans `table`) */
export type TeamBracketMatchPlan = TeamTableauMatchPlan & { table: string | null };

/** Tableau principal tiré (fait du journal) au format des tableaux */
export function mainBracketTable(
  competitionId: string,
  tableau: TeamTableauPlan
): TeamBracketTable {
  const placement: (string | null)[] = new Array(tableau.size).fill(null);
  for (const s of tableau.slots) {
    placement[s.position * 2] = s.teamAId;
    placement[s.position * 2 + 1] = s.teamBId;
  }
  return { id: competitionId, firstPlace: 1, size: tableau.size, placement, source: null };
}

/** Premier tour d'un tableau (cases), comme TeamTableauGenerated */
export function bracketTablePlan(table: TeamBracketTable): TeamTableauPlan {
  const round = table.size / 2;
  return {
    size: table.size,
    slots: Array.from({ length: round }, (_, position) => {
      const a = table.placement[position * 2] ?? null;
      const b = table.placement[position * 2 + 1] ?? null;
      return { round, position, teamAId: a, teamBId: b, isBye: !(a && b) };
    }),
  };
}

/** Emplacements d'un tableau de taille `size` : équipes dans l'ordre d'entrée, table de placement */
function placeIds(ordered: readonly string[], size: number): (string | null)[] {
  const out: (string | null)[] = new Array(size).fill(null);
  generateSeedingChart(size).forEach((seed, pos) => {
    out[pos] = ordered[seed - 1] ?? null;
  });
  return out;
}

const asRow = (m: TeamBracketMatchState): TeamMatchRow => ({
  id: '',
  scoreBoutsA: 0,
  scoreBoutsB: 0,
  currentBoutIndex: 0,
  bouts: [],
  ...m,
});

/** Résolution des cases d'un tableau (même règle que le tableau principal) */
function resolver(table: TeamBracketTable, matches: TeamMatchesByTable) {
  const teamById = new Map<string, TeamRow>();
  const row = (id: string | null) => {
    if (!id) return null;
    if (!teamById.has(id)) teamById.set(id, { id, name: id, club: '', fencers: [] });
    return teamById.get(id)!;
  };
  const placements = table.placement.map(row);
  const own = matches.get(table.id) ?? [];
  for (const m of own) {
    row(m.teamAId);
    row(m.teamBId);
  }
  const byKey = new Map(own.map(m => [`${m.round}-${m.position}`, asRow(m)]));
  return (round: number, position: number) =>
    resolveTeamTableauSlot(round, position, table.size, placements, byKey, teamById);
}

/**
 * Tour `round` (nombre de rencontres) d'un tableau : perdants des rencontres terminées ; tour
 * fini quand chaque case est un exempt (ou vide) ou une rencontre terminée
 */
export function roundLosers(
  table: TeamBracketTable,
  matches: TeamMatchesByTable,
  round: number
): { losers: string[]; complete: boolean } {
  const slotAt = resolver(table, matches);
  const losers: string[] = [];
  let complete = true;
  for (let position = 0; position < round; position++) {
    const slot = slotAt(round, position);
    if (slot.isBye) continue;
    const m = slot.match;
    if (!m || m.status !== 'finished' || !m.winnerId || !slot.teamA || !slot.teamB) {
      complete = false;
      continue;
    }
    losers.push(m.winnerId === slot.teamA.id ? slot.teamB.id : slot.teamA.id);
  }
  return { losers, complete };
}

/** Case d'un tour : exempt (équipe et côté d'où elle vient), case vide, rencontre ou attente */
export interface BracketRoundSlot {
  position: number;
  /** Équipe exempte de la case (avance sans rencontre) ; null sinon */
  byeTeamId: string | null;
  /** Côté de l'exempt dans la case (A : emplacement pair) */
  byeSide: 'A' | 'B' | null;
  teamAId: string | null;
  teamBId: string | null;
}

/** Cases du tour `round` d'un tableau (export, affichage), même règle que l'avancement */
export function bracketRoundSlots(
  table: TeamBracketTable,
  matches: TeamMatchesByTable,
  round: number
): BracketRoundSlot[] {
  const slotAt = resolver(table, matches);
  const first = round === table.size / 2;
  // Côté d'une équipe exempte : branche gauche (A) ou droite (B) de la case
  const sideOf = (teamId: string, position: number): 'A' | 'B' => {
    if (first) return table.placement[position * 2] === teamId ? 'A' : 'B';
    const left = slotAt(round * 2, position * 2);
    const fromLeft = left.isBye ? left.team?.id === teamId : left.match?.winnerId === teamId;
    return fromLeft ? 'A' : 'B';
  };
  return Array.from({ length: round }, (_, position) => {
    const slot = slotAt(round, position);
    const bye = slot.isBye ? (slot.team?.id ?? null) : null;
    return {
      position,
      byeTeamId: bye,
      byeSide: bye ? sideOf(bye, position) : null,
      teamAId: slot.teamA?.id ?? null,
      teamBId: slot.teamB?.id ?? null,
    };
  });
}

/**
 * Tableaux de classement tirés (docs/adr/0046) : ceux dont le tour d'origine est fini et dont la
 * première place est ≤ `placesUpTo`, dans l'ordre de création de la règle (pour chaque tableau,
 * du plus grand tour au plus petit, chaque tableau suivi des siens). `seedIds` : équipes du
 * tableau principal dans l'ordre d'entrée (tête de série 1 d'abord).
 */
export function teamClassificationTables(
  competitionId: string,
  tableau: TeamTableauPlan,
  seedIds: readonly string[],
  matches: TeamMatchesByTable,
  placesUpTo?: number
): TeamBracketTable[] {
  const seed = new Map(seedIds.map((id, i) => [id, i]));
  const entry = (id: string) => seed.get(id) ?? Number.MAX_SAFE_INTEGER;
  const out: TeamBracketTable[] = [];
  const visit = (t: TeamBracketTable) => {
    for (let k = t.size / 2; k >= 2; k /= 2) {
      // Principal : les perdants des demi-finales jouent sa petite finale (case t1-1)
      if (t.source === null && k === 2) continue;
      const firstPlace = t.firstPlace + k;
      if (placesUpTo !== undefined && firstPlace > placesUpTo) continue;
      const { losers, complete } = roundLosers(t, matches, k);
      if (!complete || losers.length === 0) continue;
      const ordered = [...losers].sort((a, b) => entry(a) - entry(b));
      const child: TeamBracketTable = {
        id: classificationTableId(competitionId, firstPlace),
        firstPlace,
        size: k,
        placement: placeIds(ordered, k),
        source: { tableId: t.id, round: k },
      };
      out.push(child);
      visit(child);
    }
  };
  visit(mainBracketTable(competitionId, tableau));
  return out;
}

/** Réglages des places tirées (formule, docs/adr/0046) */
export interface TeamAllPlacesOptions extends TeamTableauOptions {
  /** « Toutes les places » : tableaux de classement (et petite finale) */
  allPlaces?: boolean;
  /** Dernière place tirée ; absente : toutes */
  placesUpTo?: number;
}

/**
 * Rencontres à créer, tableau principal puis tableaux de classement : toute case dont les deux
 * équipes sont connues et qui n'a pas encore de rencontre. Le principal suit
 * planTeamTableauMatches (petite finale avec « toutes les places »), chaque tableau de
 * classement la même règle, sans petite finale (les perdants de ses demi-finales ont leur
 * propre tableau de 2).
 */
export function planTeamBracketMatches(
  competitionId: string,
  tableau: TeamTableauPlan,
  seedIds: readonly string[],
  matches: TeamMatchesByTable,
  teams: readonly TeamRow[],
  teamSize: number,
  weapon: Weapon,
  options: TeamAllPlacesOptions = {}
): TeamBracketMatchPlan[] {
  const { allPlaces, placesUpTo, ...rest } = options;
  const main = planTeamTableauMatches(
    competitionId,
    tableau,
    matches.get(competitionId) ?? [],
    teams,
    teamSize,
    weapon,
    { ...rest, thirdPlace: !!rest.thirdPlace || !!allPlaces }
  ).map(p => ({ ...p, table: null }));
  if (!allPlaces) return main;
  const out: TeamBracketMatchPlan[] = [...main];
  for (const t of teamClassificationTables(competitionId, tableau, seedIds, matches, placesUpTo)) {
    const plans = planTeamTableauMatches(
      t.id,
      bracketTablePlan(t),
      matches.get(t.id) ?? [],
      teams,
      teamSize,
      weapon,
      { pairs: rest.pairs }
    );
    out.push(...plans.map(p => ({ ...p, table: t.id })));
  }
  return out;
}

/** Tableau d'une rencontre de tableau : `table` du journal, sinon son identifiant sans `-t<tour>-<pos>` */
export function tableOfMatch(m: {
  matchId?: string;
  id?: string;
  table?: string | null;
  round: number | null;
  position: number | null;
}): string {
  if (m.table) return m.table;
  const id = m.matchId ?? m.id ?? '';
  const suffix = `t${m.round}-${m.position}`;
  if (!id.endsWith(suffix)) return id;
  const head = id.slice(0, -suffix.length);
  return head.endsWith('-') ? head.slice(0, -1) : head;
}

/**
 * Rencontres formées par le résultat d'une rencontre de tableau (réouverture, ADR-0046) : la
 * case suivante de son tableau (vainqueur), la petite finale pour une demi-finale du principal,
 * et toutes les rencontres du tableau de classement de ses perdants (son placement en dépend).
 * `competitionId` : table_id du principal.
 */
export function dependentTeamMatches<
  M extends { round: number | null; position: number | null; table?: string | null },
>(
  competitionId: string,
  match: { round: number; position: number; table: string },
  all: readonly M[],
  tableOf: (m: M) => string
): M[] {
  const isMain = match.table === competitionId;
  const fp = isMain ? 1 : Number(match.table.slice(match.table.lastIndexOf('-c') + 2));
  const isThird = isMain && match.round === THIRD_PLACE_SLOT.round && match.position === 1;
  if (isThird) return [];
  const nextRound = match.round / 2;
  const nextPos = Math.floor(match.position / 2);
  const child = match.round >= 2 ? classificationTableId(competitionId, fp + match.round) : null;
  return all.filter(x => {
    const t = tableOf(x);
    if (t === match.table && match.round > 1 && x.round === nextRound && x.position === nextPos)
      return true;
    if (
      isMain &&
      match.round === 2 &&
      t === match.table &&
      x.round === THIRD_PLACE_SLOT.round &&
      x.position === THIRD_PLACE_SLOT.position
    )
      return true;
    return !(isMain && match.round === 2) && child !== null && t === child;
  });
}
