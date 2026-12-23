/**
 * BPM - Escrime - Cartes des arbitres disponibles
 * Licensed under GPL-3.0
 */

import React from 'react';
import { presenceText } from '../DayUnavailabilityPanel';
import { formatAssignment } from '../eventDayFormat';
import type { Match, Referee } from '../../../shared/types';
import { getRefereePresence, REFEREE_PRESENCE_LABELS } from '../../../shared/utils/refereeStats';
import { PRESENCE_COLORS } from './presenceColors';
import { HEADING, SUB_TEXT } from '../refereeManager.styles';
import type { RefereeManagerState } from './useRefereeManager';
import { useTranslation } from '../../hooks/useTranslation';

interface Props {
  absences: RefereeManagerState['absences'];
  busyElsewhere: RefereeManagerState['busyElsewhere'];
  getRefereeStats: RefereeManagerState['getRefereeStats'];
  referees: Referee[];
  matches: Match[];
}

export const AvailableReferees: React.FC<Props> = ({
  absences,
  busyElsewhere,
  getRefereeStats,
  referees,
  matches,
}) => {
  const { t } = useTranslation();
  return (
    <div className="referee-manager-2">
      <h3 style={HEADING}>{t('refereeManager.available')}</h3>
      <div className="referee-manager-3">
        {referees.map(referee => {
          const stats = getRefereeStats(referee.id);
          return (
            <div
              key={referee.id}
              style={{
                background: referee.status !== 'unavailable' ? '#f0fdf4' : '#fef2f2',
                padding: '1rem',
                borderRadius: '8px',
                border: '1px solid',
                borderColor: referee.status !== 'unavailable' ? '#86efac' : '#fecaca',
              }}
            >
              <div className="referee-manager-4">
                {referee.firstName} {referee.lastName}
              </div>
              {/* Carte sur fond clair (vert/rouge) : texte sombre dans les deux thèmes */}
              <div style={{ ...SUB_TEXT, color: 'var(--color-text-light)' }}>
                {referee.category} • {referee.club || 'Sans club'}
              </div>
              <div
                style={{
                  marginTop: '0.25rem',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: PRESENCE_COLORS[getRefereePresence(referee, matches)],
                }}
              >
                {REFEREE_PRESENCE_LABELS[getRefereePresence(referee, matches)]}
              </div>
              {absences[referee.id] && (
                <div className="event-day-busy event-day-busy--small">
                  {presenceText(absences[referee.id], t)}
                </div>
              )}
              {busyElsewhere[referee.id] && (
                <div className="event-day-busy event-day-busy--small">
                  {t('eventDay.busy_elsewhere', {
                    where: busyElsewhere[referee.id].map(a => formatAssignment(a, t)).join(' ; '),
                  })}
                </div>
              )}
              <div className="referee-manager-5">
                <span className="referee-manager-6">
                  {t('refereeManager.today_matches', { n: stats.todayMatches })}
                </span>
                <br />
                <span className="referee-manager-6">
                  {t('refereeManager.total_n', { n: stats.totalMatches })}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
