/**
 * BPM - Escrime - Utilitaires du gestionnaire d'équipes (découpage de TeamManagerView, #2200)
 * Licensed under GPL-3.0
 */

import type { TeamMatchRow } from '../../../shared/domain/teams/team.types';
import type {
  useTeamCompetition,
  TeamClassificationTableView,
} from '../../hooks/useTeamCompetition';

export type RunTeamCommand = ReturnType<typeof useTeamCompetition>['run'];

export /** Rang saisi : entier ≥ 1, sinon aucun */
const parseRank = (v: string): number | undefined => {
  const n = parseInt(v, 10);
  return Number.isInteger(n) && n >= 1 ? n : undefined;
};

/** Score du relais en cours, compté à l'écran jusqu'à la fin du relais */
export type Draft = { scoreA: number; scoreB: number };

/** Aucun tableau de classement (« toutes les places », docs/adr/0046) */
export const NO_TABLES: TeamClassificationTableView[] = [];

export const relayScoresOf = (m: TeamMatchRow) =>
  m.bouts.map(b => ({
    order: b.boutOrder,
    scoreA: b.scoreA,
    scoreB: b.scoreB,
    finished: b.status === 'finished',
  }));
