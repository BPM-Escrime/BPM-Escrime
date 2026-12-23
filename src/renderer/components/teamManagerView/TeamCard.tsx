/**
 * BPM - Escrime - Carte d'une équipe : tireurs et affectation (découpage de TeamManagerView, #2200)
 * Licensed under GPL-3.0
 */

import React from 'react';
import { TriangleAlert } from 'lucide-react';
import { Fencer } from '../../../shared/types';
import { TeamRow } from '../../../shared/domain/teams/team.types';
import { useTranslation } from '../../hooks/useTranslation';
import { Icon } from '../common/Icon';
import type { useTeamCompetition } from '../../hooks/useTeamCompetition';
import type { TeamRoster } from './useTeamRoster';

interface Props {
  team: TeamRow;
  fencers: Fencer[];
  allTeamFencerIds: Set<string>;
  teamSize: number;
  reserveCount: number;
  withdrawn: ReturnType<typeof useTeamCompetition>['withdrawn'];
  roster: TeamRoster;
}

export const TeamCard: React.FC<Props> = ({
  team,
  fencers,
  allTeamFencerIds,
  teamSize,
  reserveCount,
  withdrawn,
  roster,
}) => {
  const { t } = useTranslation();
  const {
    rankDraft,
    setRankDraft,
    editTeamId,
    setEditTeamId,
    selectedFencerId,
    setSelectedFencerId,
    selectedOrder,
    setSelectedOrder,
    selectedIsReserve,
    setSelectedIsReserve,
    handleSaveRanking,
    handleDeleteTeam,
    handleUpsertFencer,
    handleRemoveFencer,
  } = roster;
  const isEditing = editTeamId === team.id;
  const mainFencers = team.fencers
    .filter(f => !f.isReserve)
    .sort((a, b) => a.teamOrder - b.teamOrder);
  const reserves = team.fencers.filter(f => f.isReserve);
  const valid = mainFencers.length === teamSize;
  const availableFencers = fencers.filter(
    f => !allTeamFencerIds.has(f.id) || team.fencers.some(tf => tf.fencerId === f.id)
  );

  return (
    <div
      className={`border rounded-lg overflow-hidden ${valid ? 'border-green-200' : 'border-yellow-300'}`}
    >
      <div className="flex items-center justify-between px-4 py-3 bg-gray-50">
        <div>
          <span className="font-semibold text-gray-900">{team.name}</span>
          <span className="text-sm text-gray-400 ml-2">{team.club}</span>
          {team.ranking != null && (
            <span className="ml-2 text-xs text-gray-500">
              {t('teamManager.entry_rank_badge', { n: team.ranking })}
            </span>
          )}
          {withdrawn[team.id] && (
            <span className="ml-2 text-xs text-red-600 font-semibold">
              {t(
                withdrawn[team.id].reason === 'exclusion'
                  ? 'teams.statusExcluded'
                  : 'teams.statusAbandoned'
              )}
            </span>
          )}
          {valid ? (
            <span className="ml-2 text-xs text-green-600 font-medium">
              {t('teamManager.complete')}
            </span>
          ) : (
            <span className="ml-2 text-xs text-yellow-600 font-medium">
              <Icon icon={TriangleAlert} />{' '}
              {t('plural.fencers_missing', { count: teamSize - mainFencers.length })}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => {
              setEditTeamId(isEditing ? null : team.id);
              setRankDraft(team.ranking != null ? String(team.ranking) : '');
            }}
            className="text-xs px-3 py-1 rounded border border-gray-300 text-gray-600 hover:bg-gray-100"
          >
            {isEditing ? 'Fermer' : 'Gérer'}
          </button>
          <button
            aria-label={t('actions.delete')}
            onClick={() => handleDeleteTeam(team.id)}
            className="text-xs px-3 py-1 rounded border border-red-200 text-red-600 hover:bg-red-50"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Tireurs actuels */}
      <div className="px-4 py-2 flex flex-wrap gap-2">
        {mainFencers.map(f => (
          <div
            key={f.fencerId}
            className="flex items-center gap-1 bg-blue-50 border border-blue-200 rounded px-2 py-1 text-xs"
          >
            <span className="font-bold text-blue-700">#{f.teamOrder}</span>
            <span>
              {f.fencerLastName} {f.fencerFirstName}
            </span>
            {isEditing && (
              <button
                aria-label={t('actions.remove')}
                onClick={() => handleRemoveFencer(team.id, f.fencerId, f.teamOrder, false)}
                className="text-red-400 hover:text-red-600 ml-1"
              >
                ✕
              </button>
            )}
          </div>
        ))}
        {reserves.map(reserve => (
          <div
            key={reserve.fencerId}
            className="flex items-center gap-1 bg-gray-50 border border-gray-300 rounded px-2 py-1 text-xs"
          >
            <span className="text-gray-500">{t('teamManager.reserve_short')}</span>
            <span>
              {reserve.fencerLastName} {reserve.fencerFirstName}
            </span>
            {isEditing && (
              <button
                aria-label={t('actions.remove')}
                onClick={() =>
                  handleRemoveFencer(team.id, reserve.fencerId, reserve.teamOrder, true)
                }
                className="text-red-400 hover:text-red-600 ml-1"
              >
                ✕
              </button>
            )}
          </div>
        ))}
        {team.fencers.length === 0 && (
          <span className="text-xs text-gray-400 italic">{t('teamManager.no_fencer')}</span>
        )}
      </div>

      {/* Formulaire affectation */}
      {isEditing && (
        <div className="px-4 py-3 bg-blue-50 border-t border-blue-100 flex gap-3 items-end flex-wrap">
          <div>
            <label htmlFor={`team-fencer-${team.id}`} className="text-xs text-gray-600 block mb-1">
              {t('teamManager.fencer')}
            </label>
            <select
              id={`team-fencer-${team.id}`}
              value={selectedFencerId}
              onChange={e => setSelectedFencerId(e.target.value)}
              className="border border-gray-300 rounded px-2 py-1.5 text-sm"
            >
              <option value="">{t('teamManager.select')}</option>
              {availableFencers.map(f => (
                <option key={f.id} value={f.id}>
                  {f.lastName} {f.firstName ?? ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor={`team-position-${team.id}`}
              className="text-xs text-gray-600 block mb-1"
            >
              {t('teamManager.position')}
            </label>
            <select
              id={`team-position-${team.id}`}
              value={selectedOrder}
              onChange={e => setSelectedOrder(Number(e.target.value))}
              className="border border-gray-300 rounded px-2 py-1.5 text-sm"
            >
              {Array.from({ length: teamSize }, (_, i) => i + 1).map(n => (
                <option key={n} value={n}>
                  #{n}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id={`res-${team.id}`}
              checked={selectedIsReserve}
              disabled={
                reserves.length >= reserveCount &&
                !reserves.some(r => r.fencerId === selectedFencerId)
              }
              onChange={e => setSelectedIsReserve(e.target.checked)}
            />
            <label htmlFor={`res-${team.id}`} className="text-sm text-gray-600">
              {t('teamManager.reserve_max', { n: reserveCount })}
            </label>
          </div>
          <div>
            <label htmlFor={`rank-${team.id}`} className="text-xs text-gray-600 block mb-1">
              {t('teamManager.entry_rank')}
            </label>
            <input
              id={`rank-${team.id}`}
              type="number"
              min={1}
              value={rankDraft}
              onChange={e => setRankDraft(e.target.value)}
              placeholder={t('teamManager.entry_rank_ph')}
              className="w-20 border border-gray-300 rounded px-2 py-1.5 text-sm"
            />
            <button
              onClick={() => void handleSaveRanking(team.id)}
              className="ml-1 px-2 py-1.5 text-xs rounded border border-gray-300 text-gray-700 hover:bg-gray-50"
            >
              {t('teamManager.entry_rank_save')}
            </button>
          </div>
          <button
            onClick={handleUpsertFencer}
            disabled={
              !selectedFencerId ||
              (selectedIsReserve &&
                reserves.length >= reserveCount &&
                !reserves.some(r => r.fencerId === selectedFencerId))
            }
            className="px-3 py-1.5 bg-blue-600 text-white text-sm rounded hover:bg-blue-700 disabled:opacity-40"
          >
            {t('teamManager.assign')}
          </button>
        </div>
      )}
    </div>
  );
};
