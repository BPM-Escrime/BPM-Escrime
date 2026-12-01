/**
 * BPM - Escrime - Code court d'une rencontre de tableau par équipes (#2476)
 * Même codification que l'individuel (shared/domain/tableau/matchCode) : un tour de k rencontres
 * est un tableau de 2k (`round` = k), la petite finale (case t1-1) a sa propre suite. Lettres
 * dans l'ordre de l'export XML (teamBracket + layoutSuites, docs/adr/0046), sur la structure
 * prévue : tableau principal, puis pour chaque tour la suite de ses perdants (tableau de
 * classement `<épreuve>-c<première place>`, petite finale à la demi-finale). Pur.
 * Licensed under GPL-3.0
 */
import { drawsPlace } from '../tableau/tableauCalculations';
import { calculateTableSize } from '../tableau/tableSeeding';
import { matchCode, suiteLetter, type MatchCodeOptions } from '../tableau/matchCode';
import type { CompetitionSettings } from '../../types';
import { phaseSettings, placesUpToOfPhase } from '../formula/formulaV2';
import { teamFormatOf } from './relay';
import { classificationTableId } from './teamClassification';
import { teamFormulaOf } from './teamMatchRule';
import { isThirdPlaceSlot } from './teamTableau';

const THIRD = '#3';

/**
 * « Toutes les places » d'une formule d'équipe en relais FIE et sa borne (docs/adr/0046) ;
 * arène Sabre Laser et épreuve sans formule d'équipe : non. Lu par le moteur et par l'écran.
 */
export function teamAllPlacesOf(comp: {
  isTeamEvent?: boolean;
  settings?: Partial<CompetitionSettings> | null;
}): { allPlaces: boolean; placesUpTo?: number } {
  const formula = teamFormulaOf(comp);
  if (!formula || teamFormatOf(comp.settings) === 'laser-arena') return { allPlaces: false };
  const phase = phaseSettings(formula, { kind: 'tableau' });
  if (!phase?.allPlaces) return { allPlaces: false };
  const placesUpTo = placesUpToOfPhase(phase);
  return { allPlaces: true, ...(placesUpTo ? { placesUpTo } : {}) };
}

/**
 * Lettres des suites d'un tableau d'équipes de taille `size` à `entrants` équipes (clés :
 * table_id, `<id>#3`). Un tour sans rencontre jouée (exempts seulement) n'a pas de tableau de
 * classement, comme teamClassificationTables : les équipes restantes d'un tableau passent le tour
 * de k rencontres par max(0, restantes - k) rencontres jouées.
 */
export function teamSuiteLetters(
  competitionId: string,
  size: number,
  entrants: number,
  options: MatchCodeOptions = {}
): Map<string, string> {
  const letters = new Map<string, string>();
  let next = 0;
  const take = (key: string) => letters.set(key, suiteLetter(next++));
  const visit = (
    id: string,
    firstPlace: number,
    tableSize: number,
    teams: number,
    isMain: boolean
  ) => {
    take(id);
    let remaining = teams;
    for (let k = tableSize / 2; k >= 2; k /= 2) {
      const losers = Math.max(0, remaining - k);
      remaining -= losers;
      if (isMain && k === 2) {
        take(id + THIRD);
        continue;
      }
      const fp = firstPlace + k;
      if (losers > 0 && options.allPlaces && drawsPlace(fp, options.placesUpTo))
        visit(classificationTableId(competitionId, fp), fp, k, losers, false);
    }
  };
  if (size >= 2) visit(competitionId, 1, size, entrants, true);
  else take(competitionId);
  return letters;
}

/** Rencontre de tableau d'équipes : tableau (null ou épreuve : principal), tour, case */
export interface TeamCodeMatch {
  table?: string | null;
  round?: number | null;
  position?: number | null;
}

/**
 * Code d'une rencontre de tableau d'équipes, ou undefined hors tableau (poule, case incomplète).
 * Un tableau hors de la structure prévue reçoit les lettres suivantes, à la demande.
 */
export function teamMatchCoder(
  competitionId: string,
  size: number,
  entrants: number,
  options: MatchCodeOptions = {}
): (m: TeamCodeMatch) => string | undefined {
  const letters = teamSuiteLetters(competitionId, size, entrants, options);
  let extra = letters.size;
  const letterOf = (key: string): string => {
    let l = letters.get(key);
    if (l === undefined) {
      l = suiteLetter(extra++);
      letters.set(key, l);
    }
    return l;
  };
  return m => {
    if (m.round == null || m.position == null || m.round < 1) return undefined;
    const table = m.table || competitionId;
    if (table === competitionId && isThirdPlaceSlot(m))
      return matchCode(letterOf(table + THIRD), 2, 0);
    const letter = letterOf(table);
    return matchCode(letter === 'A' ? '' : letter, m.round * 2, m.position);
  };
}

/**
 * Codes des rencontres d'un tableau d'équipes tel que l'écran et les PDF le lisent : tableau
 * principal pour `entrants` équipes, rencontres des tableaux de classement rangées par tableau
 */
export function teamRowCoder(
  competitionId: string,
  entrants: number,
  options: MatchCodeOptions,
  classificationTables: ReadonlyArray<{ id: string; matches: ReadonlyArray<{ id: string }> }>
): (m: { id: string; round?: number | null; position?: number | null }) => string | undefined {
  if (entrants < 2) return () => undefined;
  const coder = teamMatchCoder(competitionId, calculateTableSize(entrants), entrants, options);
  const tableOf = new Map<string, string>();
  for (const c of classificationTables) for (const m of c.matches) tableOf.set(m.id, c.id);
  return m => coder({ table: tableOf.get(m.id) ?? null, round: m.round, position: m.position });
}
