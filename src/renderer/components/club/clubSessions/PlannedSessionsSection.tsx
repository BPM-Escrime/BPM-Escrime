/**
 * BPM - Escrime - Mode Club (#1872) : séances prévues.
 * Licensed under GPL-3.0
 */

import React from 'react';
import {
  CalendarDays,
  ClipboardList,
  Download,
  FileDown,
  Pencil,
  Play,
  Printer,
  Share2,
  Trash2,
} from 'lucide-react';
import type { ClubSession } from '../../../../shared/types/club';
import { formatMinutes, planDuration } from '../../../../shared/utils/clubPlan';
import { useTranslation } from '../../../hooks/useTranslation';
import { Button } from '../../common/Button';
import { AgeCategoryFilter } from '../ClubAgeRange';
import { ClubFoldSection } from '../ClubFoldSection';
import type { ClubSessionPlanning } from './useClubSessionPlanning';
import type { ClubApi, RunAction } from './sessionUtils';

interface PlannedSessionsSectionProps {
  api: ClubApi;
  run: RunAction;
  future: ClubSession[];
  listCategory: string;
  setListCategory: (category: string) => void;
  planning: ClubSessionPlanning;
  sessionLabel: (s: ClubSession) => string;
  showSession: (id: string) => void;
}

export const PlannedSessionsSection: React.FC<PlannedSessionsSectionProps> = ({
  api,
  run,
  future,
  listCategory,
  setListCategory,
  planning,
  sessionLabel,
  showSession,
}) => {
  const { t } = useTranslation();
  const {
    importPlan,
    setScheduleOpen,
    setPlanner,
    setExportFor,
    sharePlan,
    planOutput,
    removePlanned,
  } = planning;
  return (
    <ClubFoldSection
      id="club-planned"
      tone="violet"
      title={t('clubPlan.future', { count: future.length })}
      actions={
        <>
          <div className="club-course-filter">
            <AgeCategoryFilter
              value={listCategory}
              onChange={setListCategory}
              label={t('clubAge.course_for')}
            />
          </div>
          <Button
            icon={<Download size={15} aria-hidden="true" />}
            onClick={() => void importPlan()}
          >
            {t('clubPlan.import_plan')}
          </Button>
          <Button
            icon={<CalendarDays size={15} aria-hidden="true" />}
            onClick={() => setScheduleOpen(true)}
          >
            {t('clubSchedule.open_btn')}
          </Button>
          <Button
            data-tour="club-plan-session"
            icon={<ClipboardList size={15} aria-hidden="true" />}
            onClick={() => setPlanner({ session: null })}
          >
            {t('clubPlan.prepare')}
          </Button>
        </>
      }
    >
      {future.length === 0 ? (
        <p className="club-muted">{t('clubPlan.none_planned')}</p>
      ) : (
        <table className="table">
          <tbody>
            {future.map(s => (
              <tr key={s.id}>
                <td className="font-medium">{s.date}</td>
                <td>{sessionLabel(s)}</td>
                <td className="text-sm text-muted">
                  {t('clubPlan.summary', {
                    count: s.plan.length,
                    duration: formatMinutes(planDuration(s.plan)),
                  })}
                </td>
                <td className="club-actions">
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Pencil size={14} aria-hidden="true" />}
                    onClick={() => setPlanner({ session: s })}
                  >
                    {t('clubPlan.edit')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<FileDown size={14} aria-hidden="true" />}
                    aria-label={t('clubPlan.export')}
                    title={t('clubPlan.export')}
                    onClick={() => setExportFor(s)}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Share2 size={14} aria-hidden="true" />}
                    aria-label={t('clubPlan.share_webhook')}
                    title={t('clubPlan.share_webhook')}
                    onClick={() => void sharePlan(s)}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Printer size={14} aria-hidden="true" />}
                    aria-label={t('clubPlan.print')}
                    title={t('clubPlan.print')}
                    onClick={() => void planOutput(s, 'print')}
                  />
                  <Button
                    size="sm"
                    variant="primary"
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
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 size={14} aria-hidden="true" />}
                    aria-label={t('actions.delete')}
                    title={t('actions.delete')}
                    onClick={() => void removePlanned(s)}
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
