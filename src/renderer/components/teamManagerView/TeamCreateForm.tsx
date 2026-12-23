/**
 * BPM - Escrime - Formulaire de création d'équipe (découpage de TeamManagerView, #2200)
 * Licensed under GPL-3.0
 */

import React from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import type { TeamRoster } from './useTeamRoster';

export const TeamCreateForm: React.FC<{ roster: TeamRoster }> = ({ roster }) => {
  const { t } = useTranslation();
  const {
    newTeamName,
    setNewTeamName,
    newTeamClub,
    setNewTeamClub,
    newTeamRanking,
    setNewTeamRanking,
    creating,
    handleCreateTeam,
  } = roster;
  return (
    <div className="bg-gray-50 rounded-lg p-4 flex gap-3 items-end">
      <div className="flex-1">
        <label htmlFor="new-team-name" className="text-xs font-medium text-gray-500 block mb-1">
          {t('teamManager.team_name')}
        </label>
        <input
          id="new-team-name"
          value={newTeamName}
          onChange={e => setNewTeamName(e.target.value)}
          placeholder={t('teamManager.team_name_ph')}
          className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:ring-1 focus:ring-blue-500 focus:outline-none"
          onKeyDown={e => e.key === 'Enter' && handleCreateTeam()}
        />
      </div>
      <div className="flex-1">
        <label htmlFor="new-team-club" className="text-xs font-medium text-gray-500 block mb-1">
          {t('teamManager.club')}
        </label>
        <input
          id="new-team-club"
          value={newTeamClub}
          onChange={e => setNewTeamClub(e.target.value)}
          placeholder={t('teamManager.club_ph')}
          className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:ring-1 focus:ring-blue-500 focus:outline-none"
        />
      </div>
      <div className="w-24">
        <label htmlFor="new-team-ranking" className="text-xs font-medium text-gray-500 block mb-1">
          {t('teamManager.entry_rank')}
        </label>
        <input
          id="new-team-ranking"
          type="number"
          min={1}
          value={newTeamRanking}
          onChange={e => setNewTeamRanking(e.target.value)}
          placeholder={t('teamManager.entry_rank_ph')}
          className="w-full border border-gray-300 rounded px-3 py-2 text-sm focus:ring-1 focus:ring-blue-500 focus:outline-none"
        />
      </div>
      <button
        onClick={handleCreateTeam}
        disabled={creating || !newTeamName.trim()}
        className="px-4 py-2 bg-blue-600 text-white text-sm rounded hover:bg-blue-700 disabled:opacity-40 whitespace-nowrap"
      >
        {t('teamManager.create')}
      </button>
    </div>
  );
};
