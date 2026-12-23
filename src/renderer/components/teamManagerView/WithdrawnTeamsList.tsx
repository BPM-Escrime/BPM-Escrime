/**
 * BPM - Escrime - Équipes exclues (découpage de TeamManagerView, #2200)
 * Licensed under GPL-3.0
 */

import React from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import type { useTeamCompetition } from '../../hooks/useTeamCompetition';

interface Props {
  withdrawn: ReturnType<typeof useTeamCompetition>['withdrawn'];
  teamName: (id: string) => string;
}

export const WithdrawnTeamsList: React.FC<Props> = ({ withdrawn, teamName }) => {
  const { t } = useTranslation();
  return (
    <ul className="mt-3 text-sm space-y-1" aria-label={t('teams.withdrawnTitle')}>
      {Object.values(withdrawn)
        .filter(w => w.reason === 'exclusion')
        .map(w => (
          <li key={w.teamId} className="flex gap-2 px-3">
            <span className="font-bold text-gray-400 w-8 text-center">—</span>
            <span className="font-semibold text-gray-900">{teamName(w.teamId)}</span>
            <span className="text-red-600 font-medium">
              {t(w.reason === 'exclusion' ? 'teams.statusExcluded' : 'teams.statusAbandoned')}
            </span>
          </li>
        ))}
    </ul>
  );
};
