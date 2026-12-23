/**
 * BPM - Escrime - Mode Club (#1872) : modales de préparation, planning, bilan et export.
 * Licensed under GPL-3.0
 */

import React from 'react';
import type {
  ClubCoach,
  ClubMember,
  ClubSession,
  ClubSettings,
} from '../../../../shared/types/club';
import { ClubPlanExportModal } from '../ClubPlanExportModal';
import { ClubScheduleModal } from '../ClubScheduleModal';
import { ClubSessionFeedbackModal } from '../ClubSessionFeedback';
import { ClubSessionPlanner } from '../ClubSessionPlanner';
import type { DayMark } from '../MiniCalendar';
import type { ClubSessionPlanning } from './useClubSessionPlanning';

interface SessionModalsProps {
  clubId: string;
  settings: ClubSettings;
  sessions: ClubSession[];
  members: ClubMember[];
  coaches: ClubCoach[];
  dayMarks: Record<string, DayMark>;
  today: () => string;
  planning: ClubSessionPlanning;
}

/** Modales communes à la vue liste et à la séance affichée */
export const SessionModals: React.FC<SessionModalsProps> = ({
  clubId,
  settings,
  sessions,
  members,
  coaches,
  dayMarks,
  today,
  planning,
}) => {
  const {
    planner,
    setPlanner,
    feedbackFor,
    setFeedbackFor,
    scheduleOpen,
    setScheduleOpen,
    exportFor,
    setExportFor,
    savePlan,
    generateSchedule,
    closePeriod,
    saveFeedback,
    planOutput,
    exportPlan,
  } = planning;

  const feedbackModal = feedbackFor && (
    <ClubSessionFeedbackModal
      session={feedbackFor}
      members={members}
      onSave={(fb, per) => saveFeedback(feedbackFor, fb, per)}
      onClose={() => setFeedbackFor(null)}
    />
  );

  const exportModal = exportFor && (
    <ClubPlanExportModal
      onPdf={() => void planOutput(exportFor, 'pdf')}
      onJson={() => void exportPlan(exportFor)}
      onClose={() => setExportFor(null)}
    />
  );

  const scheduleModal = scheduleOpen && (
    <ClubScheduleModal
      coaches={coaches}
      sessions={sessions}
      today={today()}
      stripCount={settings.stripCount}
      onClose={() => setScheduleOpen(false)}
      onGenerate={generateSchedule}
      onClosePeriod={(periods, count) => void closePeriod(periods, count)}
    />
  );
  const plannerModal = planner && (
    <ClubSessionPlanner
      clubId={clubId}
      session={planner.session}
      series={
        planner.session?.seriesId
          ? sessions.filter(s => s.seriesId === planner.session?.seriesId)
          : []
      }
      prefill={planner.prefill}
      defaultDate={today()}
      defaultWeapon={settings.weapon}
      coaches={coaches}
      marks={dayMarks}
      onSave={savePlan}
      onClose={() => setPlanner(null)}
    />
  );

  return (
    <>
      {plannerModal}
      {scheduleModal}
      {feedbackModal}
      {exportModal}
    </>
  );
};
