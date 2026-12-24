/**
 * BPM - Escrime - Onglet Salle d'une journée, vue simple (#2706, docs/adr/0067) ; vue Plan
 * (#1958, docs/adr/0069) par le sélecteur « Simple · Plan · Ressources »
 * Une ligne par épreuve : arme, phase et avancement, début annoncé, fin estimée, pastille.
 * Pastille avec icône et texte (RGAA) : rouge « blocage » avec ses motifs, grise « sans
 * horaire », « terminée » ; avec un plan publié (#2702, docs/adr/0079) orange « en retard de N min »
 * et bleue « à l'heure ». Jamais de vert. Fin annoncée (sans signe) à côté de la fin estimée
 * (« ≈ HH:MM »). Un clic sur le titre ouvre l'épreuve.
 * Vue « Ressources » (#2474, docs/adr/0111) : arbitres et pistes (DayResourcesView).
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { CalendarCheck, CircleAlert, CircleCheck, Clock, Hourglass } from 'lucide-react';
import type { DayTimelineBlock, DayTimelineRow } from '../../../shared/types/eventDay';
import { categoryLabel } from '../../../shared/utils/categoryLabel';
import { formatDay, formatTime } from '../../../shared/utils/localeFormat';
import { useTranslation } from '../../../renderer/hooks/useTranslation';
import { CompetitionProgressLine } from '../../../renderer/components/CompetitionProgressLine';
import { useDayTimeline } from '../hooks/useDayTimeline';
import { DayPlanView } from './DayPlanView';
import { DayResourcesView } from './DayResourcesView';

const WEAPON_KEYS: Record<string, string> = {
  E: 'epee',
  F: 'foil',
  S: 'sabre',
  L: 'laser',
  C: 'custom',
};
const GENDER_KEYS: Record<string, string> = { M: 'male', F: 'female', X: 'mixed' };

const hhmm = (iso: string): string => formatTime(iso, { hour: '2-digit', minute: '2-digit' });
const minutesSince = (since: string, now: string): number =>
  Math.max(0, Math.floor((Date.parse(now) - Date.parse(since)) / 60_000));

interface DayRoomViewProps {
  dayId: string;
  /** Ouvre l'épreuve (fenêtre principale, ou renvoyée à la principale depuis une fenêtre détachée) */
  onOpenCompetition: (competitionId: string) => void;
}

export const DayRoomView: React.FC<DayRoomViewProps> = ({ dayId, onOpenCompetition }) => {
  const { t } = useTranslation();
  const { timeline, error, reload } = useDayTimeline(dayId);
  const [view, setView] = useState<'simple' | 'plan' | 'resources'>('simple');

  if (!timeline) {
    return (
      <div className="day-room">
        <p className="day-room-empty" role="status">
          {error ? t('dayRoom.load_error') : t('dayRoom.loading')}
        </p>
      </div>
    );
  }

  const blockText = (b: DayTimelineBlock): string => {
    const n = minutesSince(b.since, timeline.now);
    switch (b.kind) {
      case 'phase_settled':
        return t('dayRoom.block_phase_settled', { n });
      case 'strip_idle':
        return t('dayRoom.block_strip_idle', { strip: b.strip ?? '?', n });
      case 'match_waiting':
        return t('dayRoom.block_match_waiting', { strip: b.strip ?? '?', n });
    }
  };

  const weaponText = (w: string) => (WEAPON_KEYS[w] ? t(`weapons.${WEAPON_KEYS[w]}`) : w);
  const genderText = (g: string) => (GENDER_KEYS[g] ? t(`genders.${GENDER_KEYS[g]}`) : g);

  const status = (row: DayTimelineRow) => {
    if (row.status === 'blocked') {
      return (
        <div className="day-room-status day-room-status--blocked">
          <span className="day-room-badge">
            <CircleAlert size={14} aria-hidden="true" />
            {t('dayRoom.status_blocked')}
          </span>
          <ul className="day-room-reasons">
            {row.blocks.map(b => (
              <li key={`${b.kind}-${b.strip ?? ''}`}>{blockText(b)}</li>
            ))}
          </ul>
        </div>
      );
    }
    if (row.status === 'late') {
      return (
        <span className="day-room-badge day-room-status--late">
          <Hourglass size={14} aria-hidden="true" />
          {t('dayRoom.status_late', { n: row.lateMinutes ?? 0 })}
        </span>
      );
    }
    if (row.status === 'on_time') {
      return (
        <span className="day-room-badge day-room-status--on-time">
          <CalendarCheck size={14} aria-hidden="true" />
          {t('dayRoom.status_on_time')}
        </span>
      );
    }
    if (row.status === 'finished') {
      return (
        <span className="day-room-badge day-room-status--finished">
          <CircleCheck size={14} aria-hidden="true" />
          {t('dayRoom.status_finished')}
        </span>
      );
    }
    return (
      <span className="day-room-badge day-room-status--unscheduled">
        <Clock size={14} aria-hidden="true" />
        {t('dayRoom.status_unscheduled')}
      </span>
    );
  };

  const blocked = timeline.competitions.filter(c => c.status === 'blocked').length;
  const late = timeline.competitions.filter(c => c.status === 'late').length;
  const summary = [
    blocked > 0 ? t('dayRoom.summary_blocked', { n: blocked }) : null,
    late > 0 ? t('dayRoom.summary_late', { n: late }) : null,
  ].filter((x): x is string => x !== null);

  return (
    <div className="day-room">
      <header className="day-room-head">
        <h2 className="day-room-title">{t('dayRoom.title', { name: timeline.day.name })}</h2>
        <span className="day-room-date">{formatDay(timeline.day.date)}</span>
        <span className="day-room-updated" role="status">
          {summary.length > 0
            ? summary.join(' · ')
            : t('dayRoom.updated', { time: hhmm(timeline.now) })}
        </span>
      </header>
      <div className="day-room-views" role="group" aria-label={t('dayRoom.view')}>
        {(['simple', 'plan', 'resources'] as const).map(v => (
          <button
            key={v}
            type="button"
            className={`day-room-view${view === v ? ' day-room-view--active' : ''}`}
            aria-pressed={view === v}
            onClick={() => setView(v)}
          >
            {t(`dayRoom.view_${v}`)}
          </button>
        ))}
      </div>
      {!timeline.blockedAlert && <p className="day-room-hint">{t('dayRoom.alert_off')}</p>}
      {view === 'resources' ? (
        <DayResourcesView timeline={timeline} onChanged={reload} />
      ) : view === 'plan' && timeline.competitions.length > 0 ? (
        <DayPlanView timeline={timeline} onOpenCompetition={onOpenCompetition} onChanged={reload} />
      ) : timeline.competitions.length === 0 ? (
        <p className="day-room-empty">{t('dayRoom.no_competition')}</p>
      ) : (
        <table className="day-room-table">
          <caption className="sr-only">{t('dayRoom.caption', { name: timeline.day.name })}</caption>
          <thead>
            <tr>
              <th scope="col">{t('dayRoom.col_competition')}</th>
              <th scope="col">{t('dayRoom.col_progress')}</th>
              <th scope="col">{t('dayRoom.col_start')}</th>
              <th scope="col">{t('dayRoom.col_end')}</th>
              <th scope="col">{t('dayRoom.col_status')}</th>
            </tr>
          </thead>
          <tbody>
            {timeline.competitions.map(row => (
              <tr key={row.competitionId} className={`day-room-row day-room-row--${row.status}`}>
                <td>
                  <button
                    type="button"
                    className="day-room-open"
                    onClick={() => onOpenCompetition(row.competitionId)}
                  >
                    {row.title}
                  </button>
                  <span className="day-room-pills">
                    <span
                      className={`comp-pill comp-pill-weapon comp-weapon-${/^[EFSLC]$/.test(row.weapon) ? row.weapon : 'C'}`}
                    >
                      {weaponText(row.weapon)}
                    </span>
                    <span className="comp-pill">{genderText(row.gender)}</span>
                    <span className="comp-pill">{categoryLabel(row.category, t)}</span>
                  </span>
                </td>
                <td>
                  <CompetitionProgressLine progress={row} />
                </td>
                <td>{row.announcedStart ?? '—'}</td>
                <td>
                  {row.estimatedEnd ? (
                    <span title={t('dayRoom.end_hint')}>≈ {hhmm(row.estimatedEnd)}</span>
                  ) : (
                    '—'
                  )}
                  {row.announcedEnd && (
                    <span className="day-room-end-announced">
                      {t('dayRoom.end_announced', { time: hhmm(row.announcedEnd) })}
                    </span>
                  )}
                </td>
                <td>{status(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {view === 'simple' && <p className="day-room-hint">{t('dayRoom.legend')}</p>}
    </div>
  );
};

export default DayRoomView;
