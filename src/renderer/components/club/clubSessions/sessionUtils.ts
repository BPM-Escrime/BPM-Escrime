/**
 * BPM - Escrime - Mode Club (#1872) : séances, types et calculs d’affichage partagés.
 * Licensed under GPL-3.0
 */

import type { ClubBout, ClubCoach, ClubSession } from '../../../../shared/types/club';
import { inAgeRange } from '../../../../shared/utils/clubAge';
import { localIsoDate } from '../../../../shared/utils/clubStats';
import type { useClubApi } from '../../../api/clubApi';
import type { useTranslation } from '../../../hooks/useTranslation';
import { ageRangeText } from '../ClubAgeRange';
import { coachNames } from '../ClubCoachPicker';
import type { DayMark } from '../MiniCalendar';

export type ClubApi = ReturnType<typeof useClubApi>;
export type Translate = ReturnType<typeof useTranslation>['t'];
/** Exécute une écriture, signale l'erreur, recharge */
export type RunAction = (fn: () => Promise<unknown>) => Promise<void>;

export interface RemoteState {
  active: boolean;
  url: string | null;
  strips: number;
}

/** Date du jour, locale au poste (AAAA-MM-JJ) */
export const today = () => localIsoDate(new Date());
/** Séance pour la catégorie choisie : plage du cours contenant la catégorie ('' = toutes) */
export const forCategory = (s: ClubSession, cat: string) => !cat || inAgeRange(cat, s);
export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const isLive = (b: ClubBout) => b.status === 'pending' || b.status === 'in_progress';

export const coachText = (s: ClubSession, coaches: ClubCoach[], t: Translate) => {
  const names = coachNames(s.coachIds ?? [], coaches);
  return names ? t('clubCoach.by', { names }) : '';
};

/** Intitulé + catégories du cours + maîtres d'armes + série */
export const sessionLabelText = (s: ClubSession, coaches: ClubCoach[], t: Translate) =>
  [
    s.startTime ?? '',
    s.label ?? '',
    ageRangeText(s, t),
    coachText(s, coaches, t),
    s.seriesId ? t('clubPlan.series_badge') : '',
  ]
    .filter(Boolean)
    .join(' · ');

/** Jours ayant déjà une séance, marqués dans les calendriers */
export const buildDayMarks = (sessions: ClubSession[]) => {
  const dayMarks: Record<string, DayMark> = {};
  for (const s of sessions)
    if (!dayMarks[s.date] || s.status === 'open')
      dayMarks[s.date] = s.status === 'archived' ? 'closed' : s.status;
  return dayMarks;
};
