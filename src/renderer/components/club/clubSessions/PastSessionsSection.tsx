/**
 * BPM - Escrime - Mode Club (#1872) : séances passées.
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Archive, MessageSquare, Play, Trash2, Unlock } from 'lucide-react';
import type { ClubSession } from '../../../../shared/types/club';
import { formatMinutes, planDuration } from '../../../../shared/utils/clubPlan';
import { useTranslation } from '../../../hooks/useTranslation';
import { Button } from '../../common/Button';
import { EmptyState } from '../../common/EmptyState';
import { ClubFoldSection } from '../ClubFoldSection';
import type { ClubSessionPlanning } from './useClubSessionPlanning';
import type { ClubApi, RunAction } from './sessionUtils';

interface PastSessionsSectionProps {
  api: ClubApi;
  run: RunAction;
  past: ClubSession[];
  planning: ClubSessionPlanning;
  sessionLabel: (s: ClubSession) => string;
  showSession: (id: string) => void;
}

export const PastSessionsSection: React.FC<PastSessionsSectionProps> = ({
  api,
  run,
  past,
  planning,
  sessionLabel,
  showSession,
}) => {
  const { t } = useTranslation();
  const { setFeedbackFor, removePlanned, removePast } = planning;
  return (
    <ClubFoldSection
      id="club-past"
      tone="slate"
      title={t('clubSession.past_count', { count: past.length })}
    >
      {past.length === 0 ? (
        <EmptyState title={t('clubSession.none')} />
      ) : (
        <table className="table">
          <tbody>
            {past.map(s => (
              <tr key={s.id}>
                <td className="font-medium">{s.date}</td>
                <td>
                  {sessionLabel(s)}
                  {s.status === 'planned' && (
                    <span className="club-tag">{t('clubSession.not_held')}</span>
                  )}
                </td>
                <td className="text-sm text-muted">
                  {s.status === 'planned'
                    ? t('clubPlan.summary', {
                        count: s.plan.length,
                        duration: formatMinutes(planDuration(s.plan)),
                      })
                    : t('clubSession.present_count', { count: s.attendeeIds.length })}
                  {s.feedback?.rating ? ` · ${'★'.repeat(s.feedback.rating)}` : ''}
                </td>
                <td className="club-actions">
                  {s.status === 'planned' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Play size={14} aria-hidden="true" />}
                      onClick={() =>
                        void run(async () => {
                          await api.startSession(s.id);
                          showSession(s.id);
                        })
                      }
                    >
                      {t('clubPlan.start')}
                    </Button>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<MessageSquare size={14} aria-hidden="true" />}
                        onClick={() => setFeedbackFor(s)}
                      >
                        {t('clubFeedback.button')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Unlock size={14} aria-hidden="true" />}
                        onClick={() =>
                          void run(async () => {
                            await api.reopenSession(s.id);
                            showSession(s.id);
                          })
                        }
                      >
                        {t('clubSession.reopen')}
                      </Button>
                    </>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Archive size={14} aria-hidden="true" />}
                    onClick={() => void run(() => api.archiveSession(s.id))}
                  >
                    {t('clubSession.archive')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 size={14} aria-hidden="true" />}
                    aria-label={t('actions.delete')}
                    title={t('actions.delete')}
                    onClick={() => void (s.status === 'planned' ? removePlanned(s) : removePast(s))}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </ClubFoldSection>
  );
};
