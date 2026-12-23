/**
 * BPM - Escrime - Vue « équipes » : création et liste (découpage de TeamManagerView, #2200)
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Users } from 'lucide-react';
import { Fencer } from '../../../shared/types';
import { TeamRow } from '../../../shared/domain/teams/team.types';
import { useTranslation } from '../../hooks/useTranslation';
import EmptyState from '../common/EmptyState';
import { Icon } from '../common/Icon';
import type { useTeamCompetition } from '../../hooks/useTeamCompetition';
import { TeamCreateForm } from './TeamCreateForm';
import { TeamCard } from './TeamCard';
import type { TeamRoster } from './useTeamRoster';

interface Props {
  teams: TeamRow[];
  fencers: Fencer[];
  teamSize: number;
  reserveCount: number;
  withdrawn: ReturnType<typeof useTeamCompetition>['withdrawn'];
  roster: TeamRoster;
}

export const TeamListPanel: React.FC<Props> = ({
  teams,
  fencers,
  teamSize,
  reserveCount,
  withdrawn,
  roster,
}) => {
  const { t } = useTranslation();
  const allTeamFencerIds = new Set(teams.flatMap(t => t.fencers.map(f => f.fencerId)));
  return (
    <div className="space-y-4">
      {/* Formulaire création */}
      <TeamCreateForm roster={roster} />

      {teams.length === 0 && (
        <EmptyState icon={<Icon icon={Users} />} title={t('teamManager.no_team')} />
      )}

      {/* Liste équipes */}
      {teams.map(team => (
        <TeamCard
          key={team.id}
          team={team}
          fencers={fencers}
          allTeamFencerIds={allTeamFencerIds}
          teamSize={teamSize}
          reserveCount={reserveCount}
          withdrawn={withdrawn}
          roster={roster}
        />
      ))}
    </div>
  );
};
