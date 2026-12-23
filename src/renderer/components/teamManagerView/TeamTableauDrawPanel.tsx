/**
 * BPM - Escrime - Mode de tirage sous le tableau d'équipes (découpage de TeamManagerView, #2200)
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Competition } from '../../../shared/types';
import { TeamRow, TeamMatchRow } from '../../../shared/domain/teams/team.types';
import { calculateTableSize } from '../../../shared/domain/teams/teamCalculations';
import { teamDrawEntries } from '../../../shared/domain/teams/teamEntryRanking';
import { teamEntryRuleOf } from '../../../shared/domain/teams/teamMatchRule';
import { formatDay } from '../../../shared/utils/localeFormat';
import { TableauDrawPanel } from '../tableau/TableauDrawPanel';
import { useTranslation } from '../../hooks/useTranslation';
import type {
  TeamClassificationTableView,
  useTeamCompetition,
} from '../../hooks/useTeamCompetition';
import type { RunTeamCommand } from './teamManagerUtils';

interface Props {
  competition: Competition;
  teams: TeamRow[];
  teamSize: number;
  teamById: Map<string, TeamRow>;
  fencerRanking: (id: string) => number | null;
  bracketSize: number;
  tableauPlacement: string[];
  byEntryRank: boolean;
  tableauMatches: TeamMatchRow[];
  classificationTables: TeamClassificationTableView[];
  withdrawn: ReturnType<typeof useTeamCompetition>['withdrawn'];
  run: RunTeamCommand;
}

export const TeamTableauDrawPanel: React.FC<Props> = ({
  competition,
  teams,
  teamSize,
  teamById,
  fencerRanking,
  bracketSize,
  tableauPlacement,
  byEntryRank,
  tableauMatches,
  classificationTables,
  withdrawn,
  run,
}) => {
  const { t } = useTranslation();
  const competitionId = competition.id;
  return (
    <TableauDrawPanel
      competitionId={competitionId}
      competition={{
        title: competition.title,
        date: formatDay(competition.date) || null,
        weapon: competition.weapon,
      }}
      group={null}
      size={calculateTableSize(bracketSize)}
      entrants={teamDrawEntries(teams, teamSize, fencerRanking, teamEntryRuleOf(competition)).map(
        e => ({
          ...e,
          name: teamById.get(e.id)?.name ?? e.id,
          affiliation: teamById.get(e.id)?.club ?? null,
        })
      )}
      emplacements={Object.fromEntries(tableauPlacement.map((id, k) => [id, k + 1]))}
      byEntryRank={byEntryRank}
      refreshKey={tableauMatches}
      played={tableauMatches.some(
        m => m.status !== 'not_started' || m.bouts.some(b => b.status !== 'not_started')
      )}
      // Équipe retirée ou exclue sur une rencontre du tableau : le moteur refuse (team_withdrawn)
      replayBlockedReason={
        Object.values(withdrawn).some(w =>
          [...tableauMatches, ...classificationTables.flatMap(c => c.matches)].some(
            m => m.id === w.matchId
          )
        )
          ? t('tableauDraw.replay_blocked')
          : undefined
      }
      // Rejouer : le tableau existe, remplacé ; relais joués : confirmation (TableauDrawPanel),
      // puis le moteur efface rencontres, relais et cartons du tableau (ADR-0045 amendée)
      onReplay={async seed => {
        await run('generateTeamTableau', { competitionId, seed, replace: true });
      }}
    />
  );
};
