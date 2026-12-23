/**
 * BPM - Escrime - Mode Club (#1872) : ouverture d’une séance.
 * Licensed under GPL-3.0
 */

import React from 'react';
import { CalendarPlus } from 'lucide-react';
import type { ClubCoach, ClubSettings } from '../../../../shared/types/club';
import type { AgeRange } from '../../../../shared/utils/clubAge';
import type { ClubWeaponCode } from '../../../../shared/utils/clubWeapon';
import { useTranslation } from '../../../hooks/useTranslation';
import { Button } from '../../common/Button';
import { ClubFoldSection } from '../ClubFoldSection';
import { AgeRangeSelect } from '../ClubAgeRange';
import { ClubCoachPicker } from '../ClubCoachPicker';
import { ClubWeaponChips } from '../ClubWeaponSelect';
import { MiniCalendar, type DayMark } from '../MiniCalendar';
import type { ClubApi, RunAction } from './sessionUtils';

interface OpenSessionSectionProps {
  api: ClubApi;
  run: RunAction;
  clubId: string;
  settings: ClubSettings;
  coaches: ClubCoach[];
  dayMarks: Record<string, DayMark>;
  today: () => string;
  openDate: string;
  setOpenDate: (date: string) => void;
  label: string;
  setLabel: (label: string) => void;
  openWeapons: ClubWeaponCode[];
  setWeaponChoice: (weapons: ClubWeaponCode[]) => void;
  openRange: AgeRange;
  setOpenRange: (range: AgeRange) => void;
  openCoachIds: string[];
  setOpenCoachIds: (ids: string[]) => void;
  showSession: (id: string) => void;
}

export const OpenSessionSection: React.FC<OpenSessionSectionProps> = ({
  api,
  run,
  clubId,
  settings,
  coaches,
  dayMarks,
  today,
  openDate,
  setOpenDate,
  label,
  setLabel,
  openWeapons,
  setWeaponChoice,
  openRange,
  setOpenRange,
  openCoachIds,
  setOpenCoachIds,
  showSession,
}) => {
  const { t } = useTranslation();
  return (
    <ClubFoldSection id="club-open" tone="blue" title={t('clubSession.open_title')}>
      <div className="club-open-form">
        <div className="form-label">
          <MiniCalendar
            value={openDate}
            today={today()}
            marks={dayMarks}
            label={t('clubPlan.date')}
            onChange={setOpenDate}
          />
        </div>
        <div className="club-open-fields">
          <label className="form-label">
            {t('clubSession.label')}
            <input
              className="form-input"
              value={label}
              maxLength={100}
              placeholder={t('clubSession.label_ph')}
              onChange={e => setLabel(e.target.value)}
            />
          </label>
          <div className="club-row">
            <ClubWeaponChips value={openWeapons} onChange={setWeaponChoice} />
            <AgeRangeSelect value={openRange} onChange={setOpenRange} />
          </div>
          <ClubCoachPicker coaches={coaches} value={openCoachIds} onChange={setOpenCoachIds} />
          <div className="club-open-actions">
            <Button
              variant="primary"
              data-tour="club-open-session"
              icon={<CalendarPlus size={15} aria-hidden="true" />}
              onClick={() =>
                void run(async () => {
                  const created = await api.createSession(clubId, {
                    date: openDate,
                    label,
                    weapons: openWeapons,
                    stripCount: settings.stripCount,
                    ageFrom: openRange.ageFrom,
                    ageTo: openRange.ageTo,
                    coachIds: openCoachIds,
                  });
                  setLabel('');
                  setOpenCoachIds([]);
                  showSession(created.id);
                })
              }
            >
              {t('clubSession.open')}
            </Button>
          </div>
        </div>
      </div>
    </ClubFoldSection>
  );
};
