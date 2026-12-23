/**
 * BPM - Escrime - Types partagés des vues de classement (découpage de TeamManagerView, #2200)
 * Licensed under GPL-3.0
 */

import type { TeamRow } from '../../../shared/domain/teams/team.types';
import type { useTeamCompetition } from '../../hooks/useTeamCompetition';

export type TeamRankingRow = ReturnType<typeof useTeamCompetition>['poolRanking'][number] & {
  team: TeamRow;
};
export type FinalRow = { rank: number; team: TeamRow };
