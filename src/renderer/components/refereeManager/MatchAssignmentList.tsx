/**
 * BPM - Escrime - Affectation des arbitres match par match
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Lock } from 'lucide-react';
import { SMALL_BTN } from '../fencerList.styles';
import { Icon } from '../common/Icon';
import MatchRefereeRoles from '../MatchRefereeRoles';
import type { Competition, Pool, Referee } from '../../../shared/types';
import { HEADING, SUB_TEXT, MUTED_ITALIC } from '../refereeManager.styles';
import type { RefereeManagerState } from './useRefereeManager';
import { useTranslation } from '../../hooks/useTranslation';

interface Props {
  pendingMatches: RefereeManagerState['pendingMatches'];
  assignments: RefereeManagerState['assignments'];
  getConflictWarning: RefereeManagerState['getConflictWarning'];
  lockedMatchIds: RefereeManagerState['lockedMatchIds'];
  unlockMatch: RefereeManagerState['unlockMatch'];
  handleManualAssign: RefereeManagerState['handleManualAssign'];
  competition: Competition;
  pools: Pool[];
  referees: Referee[];
}

export const MatchAssignmentList: React.FC<Props> = ({
  pendingMatches,
  assignments,
  getConflictWarning,
  lockedMatchIds,
  unlockMatch,
  handleManualAssign,
  competition,
  pools,
  referees,
}) => {
  const { t } = useTranslation();
  return (
    <div>
      <h3 style={HEADING}>{t('refereeManager.assignments')}</h3>
      {pendingMatches.length === 0 && <p style={MUTED_ITALIC}>{t('refereeManager.no_pending')}</p>}
      <div className="u-stack-2">
        {pendingMatches.map(match => {
          const assignedReferee = assignments.get(match.id);
          const conflictWarning = assignedReferee
            ? getConflictWarning(match, assignedReferee)
            : null;

          return (
            <div
              key={match.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.75rem',
                background: conflictWarning ? '#fef3c7' : 'var(--color-surface-2)',
                borderRadius: '6px',
                border: '1px solid',
                borderColor: conflictWarning ? '#fbbf24' : 'var(--color-border)',
                color: conflictWarning ? 'var(--color-text)' : 'var(--color-text)',
              }}
            >
              <div className="flex-1">
                <div className="referee-manager-7">
                  {match.fencerA?.firstName} {match.fencerA?.lastName} {t('refereeManager.vs')}{' '}
                  {match.fencerB?.firstName} {match.fencerB?.lastName}
                </div>
                {match.poolId ? (
                  <div style={SUB_TEXT}>
                    {t('refereeManager.pool_n', {
                      n: pools.find(p => p.id === match.poolId)?.number ?? '',
                    })}
                  </div>
                ) : match.round ? (
                  <div style={SUB_TEXT}>
                    {t('refereeManager.tableau')}{' '}
                    {match.round === 2
                      ? t('refereeManager.final')
                      : match.round === 3
                        ? t('refereeManager.third')
                        : `T${match.round}`}
                  </div>
                ) : null}
                {assignedReferee && (
                  <MatchRefereeRoles
                    competitionId={competition.id}
                    match={match}
                    referees={referees}
                  />
                )}
              </div>

              <div className="referee-manager-8">
                {conflictWarning && <span className="referee-manager-9">{conflictWarning}</span>}
                {lockedMatchIds.has(match.id) && (
                  <button
                    type="button"
                    style={SMALL_BTN}
                    title={t('refereeManager.unlock')}
                    aria-label={t('refereeManager.unlock')}
                    onClick={() => unlockMatch(match.id)}
                  >
                    <Icon icon={Lock} /> {t('refereeManager.locked')}
                  </button>
                )}
                <select
                  aria-label={t('refereeManager.col_referee')}
                  value={assignedReferee?.id || ''}
                  onChange={e => handleManualAssign(match.id, e.target.value)}
                  className="referee-manager-10"
                >
                  <option value="">{t('refereeManager.choose')}</option>
                  {referees
                    .filter(r => r.status !== 'unavailable' || r.id === assignedReferee?.id)
                    .map(referee => (
                      <option key={referee.id} value={referee.id}>
                        {referee.firstName} {referee.lastName}
                      </option>
                    ))}
                </select>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
