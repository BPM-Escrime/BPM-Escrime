/**
 * BPM - Escrime - Origine du classement final, tirée de la formule (#2740)
 * Lignes lues de haut en bas, dans l'ordre des places : tableau (3e place, toutes les places,
 * tableau arrêté), départage des éliminés d'un même tour du tableau, éliminés des poules tour par
 * tour (classement du tour seul ou cumul des tours, #2735, ADR-0036), scission, exclus. Décrit
 * les règles de `finalRanking` et du tableau sans les rejouer. Écran, PDF et moteur. Domaine pur.
 * Licensed under GPL-3.0
 */
import {
  phaseSettings,
  placesUpToOfPhase,
  splitOf,
  type FormulaV2,
  type PhaseRef,
  type PoolRoundPhase,
  type TableauPhase,
} from '../formula/formulaV2';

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
      /**
       * Cumul avec des entrées directes dans un tour 2 à `round` (ADR-0048) : un entrant ne
       * cumule que les tours qu'il a joués (ADR-0036)
       */
      directEntries?: true;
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

/**
 * Réglages de la phase qui suit le tour de poules `round` (0 = 1er), lus par `phaseSettings` ;
 * après le dernier tour sans tableau propre : le tableau des branches (couplée, ADR-0039)
 */
function nextPhaseOf(formula: FormulaV2, round: number): PoolRoundPhase | TableauPhase | undefined {
  let pools = 0;
  let tableaux = 0;
  for (let i = 0; i < formula.phases.length; i++) {
    const p = formula.phases[i];
    if (p.kind === 'tableau') tableaux++;
    if (p.kind !== 'pool' || pools++ !== round) continue;
    const next = formula.phases[i + 1];
    if (next?.kind === 'pool') return phaseSettings(formula, { kind: 'pool', round: round + 1 });
    if (next?.kind === 'tableau')
      return phaseSettings(formula, { kind: 'tableau', index: tableaux });
    if (next) return undefined;
    return tableaux === 0 ? phaseSettings(formula, { kind: 'tableau', index: 0 }) : undefined;
  }
  return undefined;
}

/**
 * Le tour de poules `round` (0 = 1er) laisse des éliminés : règle de qualification autre que
 * « tous », ou effectif cible de la phase suivante, qui remplace cette règle (ADR-0048)
 */
const eliminates = (formula: FormulaV2, round: number): boolean =>
  phaseSettings(formula, { kind: 'pool', round }).qualification?.mode !== 'all' ||
  nextPhaseOf(formula, round)?.target !== undefined;

function tableauLine(t: TableauPhase): RankingOriginLine {
  if (t.allPlaces) {
    const placesUpTo = placesUpToOfPhase(t);
    return { kind: 'tableau', third: 'all_places', ...(placesUpTo ? { placesUpTo } : {}) };
  }
  return { kind: 'tableau', third: t.thirdPlace ? 'match' : 'tied' };
}

/**
 * Ligne du tour de poules `round` (0 = 1er) : classement de clôture du tour (`ranking`) ; la
 * répartition du tour suivant (`seeding`) ne le change pas. Au premier tour, le cumul est sans
 * effet (ADR-0036)
 */
function poolLine(
  formula: FormulaV2,
  round: number,
  rounds: number,
  places: boolean,
  criteria: PoolCriteria
): RankingOriginLine {
  const p = phaseSettings(formula, { kind: 'pool', round });
  const cumulative = round > 0 && p.ranking === 'cumulative';
  const entered =
    cumulative &&
    Array.from({ length: round }, (_, i) => i + 1).some(
      r => (phaseSettings(formula, { kind: 'pool', round: r }).entries?.length ?? 0) > 0
    );
  return {
    kind: 'pools',
    round: round + 1,
    rounds,
    cumulative,
    places,
    criteria,
    ...(entered ? { directEntries: true as const } : {}),
  };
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
  // Phases dans l'ordre, lues par l'entrée unique `phaseSettings` (ADR-0036) : tour de poules k,
  // tableau j ; sans tableau propre, le tableau des branches restées (couplée, ADR-0039), que
  // `phaseSettings` rend pour le tableau 0
  type Step = PhaseRef | { kind: 'quest' };
  const steps: Step[] = [];
  let poolIndex = 0;
  let tableauIndex = 0;
  for (const p of formula.phases) {
    if (p.kind === 'pool') steps.push({ kind: 'pool', round: poolIndex++ });
    else if (p.kind === 'tableau') steps.push({ kind: 'tableau', index: tableauIndex++ });
    else if (p.kind === 'quest') steps.push({ kind: 'quest' });
  }
  if (tableauIndex === 0 && phaseSettings(formula, { kind: 'tableau', index: 0 })) {
    steps.push({ kind: 'tableau', index: 0 });
  }
  const rounds = poolIndex;
  // Une phase plus tardive a déjà donné des places ; un tableau est déjà décrit
  let placed = false;
  let tableauSeen = false;

  // Des places les meilleures aux dernières : de la dernière phase à la première
  for (const step of [...steps].reverse()) {
    if (step.kind === 'tableau') {
      const t = phaseSettings(formula, step);
      if (!t) continue;
      lines.push(t.stopAt ? { kind: 'tableau_stopped', remaining: t.stopAt } : tableauLine(t));
      // Départage des éliminés d'un même tour : une fois, après le tableau final
      if (!tableauSeen) lines.push({ kind: 'tableau_ties' });
      tableauSeen = true;
      placed = true;
    } else if (step.kind === 'pool') {
      // Un tour qui qualifie tout le monde n'élimine personne
      if (placed && !eliminates(formula, step.round)) continue;
      lines.push(poolLine(formula, step.round, rounds, !placed, criteria));
      placed = true;
    } else {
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

const poolRoundCount = (formula: FormulaV2): number =>
  formula.phases.filter(p => p.kind === 'pool').length;

export interface PoolRankingOriginInput {
  formula: FormulaV2 | undefined;
  isLaserSabre: boolean;
  /** Tours de poules joués (1 = 1er) ; défaut : tous les tours de la formule */
  round?: number;
  /**
   * Classement de clôture du tour `round` seul (tour terminé consulté) ; sinon classement général :
   * clôture du dernier tour, puis éliminés des tours d'avant (`overallPoolRanking`)
   */
  closingOnly?: boolean;
}

/**
 * Origine du classement général des poules d'après la formule : mêmes lignes `pools` que le
 * classement final, limitées aux tours joués ; sans formule ou sans tour : aucune ligne
 */
export function poolRankingOrigin({
  formula,
  isLaserSabre,
  round,
  closingOnly,
}: PoolRankingOriginInput): RankingOriginLine[] {
  if (!formula) return [];
  const rounds = poolRoundCount(formula);
  const played = Math.min(round ?? rounds, rounds);
  if (played < 1) return [];
  const criteria: PoolCriteria = isLaserSabre ? 'quest' : 'standard';
  const lines = [poolLine(formula, played - 1, rounds, true, criteria)];
  if (closingOnly) return lines;
  // Éliminés des tours d'avant, du plus récent au premier ; un tour qui qualifie tout le monde
  // n'en laisse aucun
  for (let r = played - 2; r >= 0; r--) {
    if (!eliminates(formula, r)) continue;
    lines.push(poolLine(formula, r, rounds, false, criteria));
  }
  return lines;
}
