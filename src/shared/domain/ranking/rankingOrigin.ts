/**
 * BPM - Escrime - Origine du classement final, tirée de la formule (#2740)
 * Lignes lues de haut en bas, dans l'ordre des places : tableau (3e place, toutes les places,
 * tableau arrêté), départage des éliminés d'un même tour du tableau, éliminés des poules tour par
 * tour (classement du tour seul ou cumul des tours, #2735, ADR-0036), scission, exclus. Décrit
 * les règles de `finalRanking` et du tableau sans les rejouer. Écran, PDF et moteur. Domaine pur.
 * Licensed under GPL-3.0
 */
import type { FormulaV2, PoolRoundPhase, TableauPhase } from '../formula/formulaV2';
import { placesUpToOfPhase, playedTableauOf, splitOf } from '../formula/formulaV2';

/** Critères du classement des poules : V/M, indice, TD ; Sabre Laser : points Quest d'abord */
export type PoolCriteria = 'standard' | 'quest';

export type RankingOriginLine =
  /** Tableau final : 3e place par match, deux 3es ex aequo, ou places tirées (jusqu'à `placesUpTo`) */
  | { kind: 'tableau'; third: 'match' | 'tied' | 'all_places'; placesUpTo?: number }
  /** Tableau arrêté quand il reste `remaining` tireurs (ADR-0037) : ses éliminés suivent */
  | { kind: 'tableau_stopped'; remaining: number }
  /** Éliminés d'un même tour du tableau : classement d'entrée au tableau */
  | { kind: 'tableau_ties' }
  /**
   * Éliminés du tour `round` (1 = 1er) de poules, ou tous les classés sans tableau (`places`) ;
   * `rounds` : nombre de tours de la formule ; `cumulative` : cumul des tours 1 à `round`
   */
  | {
      kind: 'pools';
      round: number;
      rounds: number;
      cumulative: boolean;
      places: boolean;
      criteria: PoolCriteria;
    }
  /** Scission (ADR-0039) : chaque groupe est classé à part */
  | { kind: 'split' }
  /** Exclus, carton noir compris : au bas, sans rang (FIE o.74.3, o.79.2) */
  | { kind: 'excluded' };

export interface RankingOriginInput {
  formula: FormulaV2 | undefined;
  isLaserSabre: boolean;
  /** Un exclu figure au classement */
  hasExcluded?: boolean;
}

const eliminates = (p: PoolRoundPhase): boolean => p.qualification?.mode !== 'all';

function tableauLine(t: TableauPhase): RankingOriginLine {
  if (t.allPlaces) {
    const placesUpTo = placesUpToOfPhase(t);
    return { kind: 'tableau', third: 'all_places', ...(placesUpTo ? { placesUpTo } : {}) };
  }
  return { kind: 'tableau', third: t.thirdPlace ? 'match' : 'tied' };
}

/** Origine du classement final d'après la formule ; sans formule : aucune ligne */
export function rankingOrigin({
  formula,
  isLaserSabre,
  hasExcluded,
}: RankingOriginInput): RankingOriginLine[] {
  if (!formula) return [];
  const lines: RankingOriginLine[] = [];
  const criteria: PoolCriteria = isLaserSabre ? 'quest' : 'standard';
  const split = splitOf(formula);
  // Tableau des branches restées dans l'épreuve (compétition couplée, ADR-0039)
  const coupled = formula.phases.some(p => p.kind === 'tableau')
    ? undefined
    : playedTableauOf(formula);
  const phases = [...formula.phases, ...(coupled ? [coupled] : [])];
  const rounds = formula.phases.filter(p => p.kind === 'pool').length;
  let round = rounds;
  // Une phase a déjà donné des places (phase plus tardive) ; un tableau est décrit
  let placed = false;
  let tableauSeen = false;

  // Des places les meilleures aux dernières : de la dernière phase à la première
  for (const p of [...phases].reverse()) {
    if (p.kind === 'tableau') {
      lines.push(p.stopAt ? { kind: 'tableau_stopped', remaining: p.stopAt } : tableauLine(p));
      // Départage des éliminés d'un même tour : une fois, après le tableau final
      if (!tableauSeen) lines.push({ kind: 'tableau_ties' });
      tableauSeen = true;
      placed = true;
    } else if (p.kind === 'pool') {
      const current = round--;
      // Un tour qui qualifie tout le monde n'élimine personne
      if (placed && !eliminates(p)) continue;
      lines.push({
        kind: 'pools',
        round: current,
        rounds,
        cumulative: current > 1 && p.ranking === 'cumulative',
        places: !placed,
        criteria,
      });
      placed = true;
    } else if (p.kind === 'quest') {
      lines.push({
        kind: 'pools',
        round: 1,
        rounds: 1,
        cumulative: false,
        places: !placed,
        criteria: 'quest',
      });
      placed = true;
    }
  }

  if (split) lines.push({ kind: 'split' });
  if (hasExcluded) lines.push({ kind: 'excluded' });
  return lines;
}
