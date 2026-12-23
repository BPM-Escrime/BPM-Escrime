/**
 * BPM - Escrime - Mode Club (#1872) : préparation, planning, bilan et plan de cours des séances.
 * Licensed under GPL-3.0
 */

import { useState } from 'react';
import type {
  ClubDateRange,
  ClubRecurrence,
  ClubScheduleOptions,
  ClubSession,
  ClubSessionFeedback,
  ClubSessionInput,
  ClubSettings,
} from '../../../../shared/types/club';
import { planAsMessage } from '../../../../shared/utils/clubPlan';
import {
  ClubShareError,
  buildPlanFile,
  parsePlanFile,
  shareFileName,
} from '../../../../shared/utils/clubShare';
import { exportClubPlanToPDF, printClubPlan } from '../../../../shared/utils/pdfExport/clubPlanPdf';
import type { useRemoteApi } from '../../../api/remoteApi';
import { useTranslation } from '../../../hooks/useTranslation';
import { getPref } from '../../../services/preferences';
import { useConfirm } from '../../ConfirmDialog';
import { useToast } from '../../Toast';
import { openTextFile, saveTextFile } from '../clubFiles';
import { sessionWeaponsLabel } from '../ClubWeaponSelect';
import { errText, type ClubApi, type RunAction } from './sessionUtils';

interface Params {
  api: ClubApi;
  remoteServer: ReturnType<typeof useRemoteApi>;
  clubId: string;
  settings: ClubSettings;
  run: RunAction;
}

export function useClubSessionPlanning({ api, remoteServer, clubId, settings, run }: Params) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { confirm } = useConfirm();

  const [planner, setPlanner] = useState<{
    session: ClubSession | null;
    prefill?: Omit<ClubSessionInput, 'date'>;
  } | null>(null);
  const [feedbackFor, setFeedbackFor] = useState<ClubSession | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [exportFor, setExportFor] = useState<ClubSession | null>(null);

  const savePlan = (data: ClubSessionInput, recurrence?: ClubRecurrence) => {
    const target = planner?.session;
    setPlanner(null);
    const input = { ...data, planned: true, stripCount: settings.stripCount };
    void run(async () => {
      if (target) await api.updateSession(target.id, data);
      else if (recurrence) {
        const created = await api.createSeries(clubId, input, recurrence);
        showToast(t('clubPlan.series_created', { count: created.length }), 'success');
      } else await api.createSession(clubId, input);
    });
  };

  /** Séances sur jours d'ouverture (une série), puis fermetures (suppression des prévues) */
  const generateSchedule = (data: ClubSessionInput, options: ClubScheduleOptions) => {
    setScheduleOpen(false);
    void run(async () => {
      const res = await api.generateSessions(
        clubId,
        { ...data, planned: true, stripCount: settings.stripCount },
        options
      );
      showToast(
        t('clubSchedule.created', { count: res.created.length, skipped: res.skipped }),
        'success'
      );
    });
  };

  const closePeriod = async (periods: ClubDateRange[], count: number) => {
    setScheduleOpen(false);
    if (count === 0) return;
    const ok = await confirm({
      message: t('clubSchedule.close_confirm', { count, periods: periods.length }),
      confirmLabel: t('actions.delete'),
    });
    if (!ok) return;
    void run(async () => {
      const n = await api.deletePlannedInPeriods(clubId, periods);
      showToast(t('clubSchedule.deleted', { count: n }), 'success');
    });
  };

  const removePlanned = async (s: ClubSession) => {
    const ok = await confirm({
      message: t('clubPlan.delete_confirm', { date: s.date }),
      confirmLabel: t('actions.delete'),
    });
    if (ok) await run(() => api.deleteSession(s.id));
  };

  /** Supprime une séance passée (et ses combats) après confirmation */
  const removePast = async (s: ClubSession) => {
    const ok = await confirm({
      message: t('clubSession.delete_past_confirm', { date: s.date }),
      confirmLabel: t('actions.delete'),
    });
    if (ok) await run(() => api.deleteSession(s.id));
  };

  const saveFeedback = (
    s: ClubSession,
    feedback: ClubSessionFeedback,
    perMember: Record<string, string>
  ) => {
    setFeedbackFor(null);
    void run(async () => {
      await api.updateSession(s.id, { feedback });
      for (const memberId of s.attendeeIds) {
        const text = (perMember[memberId] ?? '').trim();
        if (text !== (s.memberFeedback[memberId] ?? '')) {
          await api.setMemberFeedback(s.id, memberId, text);
        }
      }
      showToast(t('clubFeedback.saved'), 'success');
    });
  };

  /** Plan de cours : export PDF ou impression, avec l'identité du club */
  const planOutput = async (s: ClubSession, mode: 'pdf' | 'print') => {
    const opts = {
      clubName: settings.name,
      logo: settings.logo,
      weaponLabel: sessionWeaponsLabel(s, t) || undefined,
    };
    try {
      if (mode === 'pdf') await exportClubPlanToPDF(s, opts);
      else await printClubPlan(s, opts);
    } catch (e) {
      showToast(errText(e), 'error');
    }
  };

  /** Plan partageable (fichier JSON sans date, présents ni bilan) */
  const exportPlan = async (s: ClubSession) => {
    try {
      if (
        await saveTextFile(shareFileName('plan', s.label), buildPlanFile(s), t('clubPlan.export'))
      ) {
        showToast(t('clubPlan.plan_exported'), 'success');
      }
    } catch (e) {
      showToast(errText(e), 'error');
    }
  };

  /** Plan de cours en message, envoyé au webhook réglé dans les paramètres (ADR-0102) */
  const sharePlan = async (s: ClubSession) => {
    const url = getPref('webhookUrl').trim();
    if (!url) {
      showToast(t('clubPlan.webhook_missing'), 'error');
      return;
    }
    const text = planAsMessage(
      s,
      { title: t('clubPlan.plan'), objectives: t('clubPlan.objectives') },
      settings.name
    );
    const result = await remoteServer.sendWebhookMessage(url, text);
    if (result.success) showToast(t('clubPlan.webhook_sent'), 'success');
    else showToast(t('clubPlan.webhook_failed'), 'error');
  };

  /** Plan reçu d'un autre utilisateur : ouvert dans l'éditeur pour choisir la date */
  const importPlan = async () => {
    try {
      const text = await openTextFile(t('clubPlan.import_plan'));
      if (text === null) return;
      setPlanner({ session: null, prefill: parsePlanFile(text) });
    } catch (e) {
      showToast(e instanceof ClubShareError ? t(`clubShare.error_${e.code}`) : errText(e), 'error');
    }
  };

  return {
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
    removePlanned,
    removePast,
    saveFeedback,
    planOutput,
    exportPlan,
    sharePlan,
    importPlan,
  };
}

export type ClubSessionPlanning = ReturnType<typeof useClubSessionPlanning>;
