/**
 * BPM - Escrime - Mode Club (#1872) : en-tête de la séance affichée.
 * Licensed under GPL-3.0
 */

import React from 'react';
import { ArrowRightLeft, List, Lock, MessageSquare, ScanLine, UserCheck } from 'lucide-react';
import type { ClubBout, ClubSession } from '../../../../shared/types/club';
import { useTranslation } from '../../../hooks/useTranslation';
import { useConfirm } from '../../ConfirmDialog';
import { Button } from '../../common/Button';
import { ageRangeText } from '../ClubAgeRange';
import { openClubSession } from '../clubSessionSwitch';
import { sessionWeaponsLabel } from '../ClubWeaponSelect';
import type { ClubApi, RunAction } from './sessionUtils';

interface SessionHeaderProps {
  api: ClubApi;
  run: RunAction;
  current: ClubSession;
  sessions: ClubSession[];
  opened: ClubSession[];
  live: ClubBout[];
  present: Set<string>;
  switchTo: string;
  setSwitchTo: (id: string) => void;
  coachText: (s: ClubSession) => string;
  sessionLabel: (s: ClubSession) => string;
  showSession: (id: string) => void;
  setScanOpen: (open: boolean) => void;
  setAttendanceOpen: (open: boolean) => void;
  setListMode: (listMode: boolean) => void;
  setFeedbackFor: (s: ClubSession) => void;
}

export const SessionHeader: React.FC<SessionHeaderProps> = ({
  api,
  run,
  current,
  sessions,
  opened,
  live,
  present,
  switchTo,
  setSwitchTo,
  coachText,
  sessionLabel,
  showSession,
  setScanOpen,
  setAttendanceOpen,
  setListMode,
  setFeedbackFor,
}) => {
  const { t } = useTranslation();
  const { confirm } = useConfirm();

  const closeSession = async () => {
    const ok = await confirm({
      message: t('clubSession.close_confirm', { count: live.length }),
      confirmLabel: t('clubSession.close'),
    });
    if (!ok) return;
    await run(() => api.closeSession(current.id));
    // Fin de séance : proposer le bilan
    setFeedbackFor({ ...current, status: 'closed' });
  };

  /** Autres séances : ouvertes, prévues (par date) puis passées récentes */
  const switchTargets = [
    ...opened.filter(s => s.id !== current.id),
    ...sessions.filter(s => s.status === 'planned').sort((a, b) => a.date.localeCompare(b.date)),
    ...sessions
      .filter(s => s.status === 'closed')
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 10),
  ];

  /** Bascule sans fermer la séance en cours : elle reste ouverte jusqu'à sa fermeture */
  const switchSession = async () => {
    const target = sessions.find(s => s.id === switchTo);
    if (!target) return;
    setSwitchTo('');
    await run(async () => {
      await openClubSession(api, target);
      showSession(target.id);
    });
  };

  return (
    <section className="club-card club-card--green">
      <div className="club-row club-row--between">
        <h2 className="club-card-title">
          {t('clubSession.current', { date: current.date })}
          {current.label ? ` · ${current.label}` : ''}
          {ageRangeText(current, t) ? ` · ${ageRangeText(current, t)}` : ''}
          {coachText(current) ? ` · ${coachText(current)}` : ''}
          {sessionWeaponsLabel(current, t) ? ` · ${sessionWeaponsLabel(current, t)}` : ''}
        </h2>
        <Button
          variant="primary"
          data-tour="club-scan"
          icon={<ScanLine size={15} aria-hidden="true" />}
          onClick={() => setScanOpen(true)}
        >
          {t('clubSession.scan')}
        </Button>
        <Button
          icon={<UserCheck size={15} aria-hidden="true" />}
          data-tour="club-attendance"
          // Pulsation bleue tant que personne n'est pointé
          className={present.size === 0 ? 'club-pulse-blue' : undefined}
          onClick={() => setAttendanceOpen(true)}
        >
          {t('clubAttendance.button', { count: present.size })}
        </Button>
        <Button
          icon={<MessageSquare size={15} aria-hidden="true" />}
          onClick={() => setFeedbackFor(current)}
        >
          {t('clubFeedback.button')}
        </Button>
        <Button
          variant="ghost"
          icon={<List size={15} aria-hidden="true" />}
          onClick={() => setListMode(true)}
        >
          {t('clubSessionMenu.all_sessions')}
        </Button>
        <Button
          variant="danger"
          icon={<Lock size={15} aria-hidden="true" />}
          onClick={() => void closeSession()}
        >
          {t('clubSession.close')}
        </Button>
      </div>
      {switchTargets.length > 0 && (
        <div className="club-row">
          <select
            className="form-input"
            value={switchTo}
            aria-label={t('clubSessionMenu.switch_to')}
            onChange={e => setSwitchTo(e.target.value)}
          >
            <option value="">{t('clubSessionMenu.switch_to')}</option>
            {switchTargets.map(s => (
              <option key={s.id} value={s.id}>
                {s.date}
                {sessionLabel(s) ? ` · ${sessionLabel(s)}` : ''}
                {s.status === 'closed' ? ` (${t('clubSessionMenu.past_tag')})` : ''}
                {s.status === 'open' ? ` (${t('clubSessionMenu.open_tag')})` : ''}
              </option>
            ))}
          </select>
          <Button
            icon={<ArrowRightLeft size={15} aria-hidden="true" />}
            disabled={!switchTo}
            onClick={() => void switchSession()}
          >
            {t('clubSessionMenu.switch')}
          </Button>
        </div>
      )}
    </section>
  );
};
