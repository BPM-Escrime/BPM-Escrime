/**
 * BPM - Escrime - Mode Club (#1872) : séances archivées.
 * Licensed under GPL-3.0
 */

import React from 'react';
import { ArchiveRestore, Trash2 } from 'lucide-react';
import type { ClubSession } from '../../../../shared/types/club';
import { useTranslation } from '../../../hooks/useTranslation';
import { Button } from '../../common/Button';
import { ClubFoldSection } from '../ClubFoldSection';
import type { ClubApi, RunAction } from './sessionUtils';

interface ArchivedSessionsSectionProps {
  api: ClubApi;
  run: RunAction;
  archived: ClubSession[];
  sessionLabel: (s: ClubSession) => string;
  removePast: (s: ClubSession) => Promise<void>;
}

export const ArchivedSessionsSection: React.FC<ArchivedSessionsSectionProps> = ({
  api,
  run,
  archived,
  sessionLabel,
  removePast,
}) => {
  const { t } = useTranslation();
  return (
    <ClubFoldSection
      id="club-archived"
      tone="stone"
      title={t('clubSession.archived_count', { count: archived.length })}
    >
      {archived.length === 0 ? (
        <p className="club-muted">{t('clubSession.none_archived')}</p>
      ) : (
        <table className="table">
          <tbody>
            {archived.map(s => (
              <tr key={s.id}>
                <td className="font-medium">{s.date}</td>
                <td>
                  {sessionLabel(s)}
                  {!s.closedAt && <span className="club-tag">{t('clubSession.not_held')}</span>}
                </td>
                <td className="text-sm text-muted">
                  {s.closedAt
                    ? t('clubSession.present_count', { count: s.attendeeIds.length })
                    : ''}
                  {s.feedback?.rating ? ` · ${'★'.repeat(s.feedback.rating)}` : ''}
                </td>
                <td className="club-actions">
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<ArchiveRestore size={14} aria-hidden="true" />}
                    onClick={() => void run(() => api.unarchiveSession(s.id))}
                  >
                    {t('clubSession.unarchive')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 size={14} aria-hidden="true" />}
                    aria-label={t('actions.delete')}
                    title={t('actions.delete')}
                    onClick={() => void removePast(s)}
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
