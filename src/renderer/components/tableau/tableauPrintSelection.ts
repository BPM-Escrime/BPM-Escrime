/**
 * BPM - Escrime - Sélection des feuilles de match du tableau à imprimer (#2492)
 * Tours du tableau principal et tours des tableaux de classement (« toutes les places »)
 * effectivement générés. Lecture seule de la structure réelle (`ConsolationBracket`,
 * identifiants `cons-…`, ADR-0046) : aucun sous-tableau fictif, même moteur d'impression.
 * Licensed under GPL-3.0
 */
import type { ConsolationBracket, TableauMatch } from '../../../shared/domain/tableau/tableauTypes';

/** Un tour d'un tableau de classement, sélectionnable à l'impression. */
export interface PlacementPrintGroup {
  /** Clé stable : identifiant du tableau de classement + tour */
  key: string;
  bracketId: string;
  round: number;
  /** Places disputées par les matchs de ce tour */
  fromPlace: number;
  toPlace: number;
  /** Matchs jouables (deux tireurs, pas d'exemption) */
  count: number;
}

/** Match jouable : ni exemption ni confrontation incomplète (pas de feuille inutile). */
export const isPrintableMatch = (m: TableauMatch): boolean =>
  !m.isBye && !!m.fencerA && !!m.fencerB;

export const placementGroupKey = (bracketId: string, round: number): string =>
  `${bracketId}:${round}`;

/** Dernière place du tableau de classement : nombre de tireurs entrés au premier tour. */
function bracketLastPlace(bracket: ConsolationBracket): number {
  const entrants = new Set<string>();
  for (const m of bracket.matches) {
    if (m.round !== bracket.size) continue;
    if (m.fencerA) entrants.add(m.fencerA.id);
    if (m.fencerB) entrants.add(m.fencerB.id);
  }
  return bracket.firstPlace + (entrants.size > 0 ? entrants.size : bracket.size) - 1;
}

/**
 * Places disputées par un tour d'un tableau de classement : le tour de N décide les N places
 * à partir de la première ; le match pour la 3ᵉ place du sous-tableau (tour 3) les places
 * première + 2 et première + 3. Bornées à la dernière place réelle du sous-tableau.
 */
export function placementRoundPlaces(
  bracket: ConsolationBracket,
  round: number
): { fromPlace: number; toPlace: number } {
  const last = bracketLastPlace(bracket);
  const fromPlace = round === 3 ? bracket.firstPlace + 2 : bracket.firstPlace;
  const toPlace = round === 3 ? bracket.firstPlace + 3 : bracket.firstPlace + round - 1;
  return { fromPlace, toPlace: Math.min(toPlace, last) };
}

/** Tours des tableaux de classement qui ont au moins un match jouable, par place puis tour. */
export function placementPrintGroups(
  brackets: readonly ConsolationBracket[]
): PlacementPrintGroup[] {
  const groups: PlacementPrintGroup[] = [];
  for (const bracket of [...brackets].sort((a, b) => a.firstPlace - b.firstPlace)) {
    const rounds = [...new Set(bracket.matches.filter(isPrintableMatch).map(m => m.round))].sort(
      (a, b) => b - a
    );
    for (const round of rounds) {
      groups.push({
        key: placementGroupKey(bracket.id, round),
        bracketId: bracket.id,
        round,
        ...placementRoundPlaces(bracket, round),
        count: bracket.matches.filter(m => m.round === round && isPrintableMatch(m)).length,
      });
    }
  }
  return groups;
}

/**
 * Matchs jouables à imprimer : tours choisis du tableau principal puis tours choisis des
 * tableaux de classement, sans doublon (un identifiant, une feuille). Chaque match de
 * classement porte son tour de classement (`group`) pour son libellé.
 */
export function selectPrintMatches(
  main: readonly TableauMatch[],
  brackets: readonly ConsolationBracket[],
  selectedRounds: ReadonlySet<number>,
  selectedPlacement: ReadonlySet<string>
): Array<{ match: TableauMatch; group?: PlacementPrintGroup }> {
  const seen = new Set<string>();
  const out: Array<{ match: TableauMatch; group?: PlacementPrintGroup }> = [];
  for (const m of main) {
    if (!selectedRounds.has(m.round) || seen.has(m.id)) continue;
    seen.add(m.id);
    out.push({ match: m });
  }
  const groups = new Map(placementPrintGroups(brackets).map(g => [g.key, g]));
  for (const bracket of [...brackets].sort((a, b) => a.firstPlace - b.firstPlace)) {
    for (const m of bracket.matches) {
      const group = groups.get(placementGroupKey(bracket.id, m.round));
      if (!group || !selectedPlacement.has(group.key) || !isPrintableMatch(m)) continue;
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      out.push({ match: m, group });
    }
  }
  return out;
}
