/**
 * BPM - Escrime - Arbitres des poules de plusieurs épreuves à la fois (#2427, docs/adr/0114) :
 * épreuves cochées, aperçu, puis écriture.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import type { EventDayRefereesResult } from '../../shared/types/eventDay';
import { useTranslation } from '../hooks/useTranslation';
import { useStationApi } from '../api/stationApi';
import { Button } from './common/Button';

interface Props {
  dayId: string;
  competitions: ReadonlyArray<{ id: string; title: string }>;
  onAssigned: () => void;
}

export const EventDayRefereeAssign: React.FC<Props> = ({ dayId, competitions, onAssigned }) => {
  const { t } = useTranslation();
  const api = useStationApi().eventDay;
  const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(new Set());
  const [replace, setReplace] = useState(false);
  const [preview, setPreview] = useState<EventDayRefereesResult | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const ids = competitions.map(c => c.id).filter(id => !unchecked.has(id));
  const titles = new Map(competitions.map(c => [c.id, c.title]));

  const run = async (dryRun: boolean) => {
    setBusy(true);
    setMessage('');
    try {
      const result = await api.assignReferees(dayId, ids, { replace, dryRun });
      setPreview(dryRun ? result : null);
      if (!dryRun) {
        setMessage(t('eventDay.assign_done'));
        onAssigned();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="event-day-assign">
      <h3>{t('eventDay.assign_title')}</h3>
      <p className="text-muted">{t('eventDay.assign_hint')}</p>
      <div className="event-day-weapons">
        {competitions.map(c => (
          <label key={c.id}>
            <input
              type="checkbox"
              checked={!unchecked.has(c.id)}
              onChange={e => {
                const next = new Set(unchecked);
                if (e.target.checked) next.delete(c.id);
                else next.add(c.id);
                setUnchecked(next);
                setPreview(null);
              }}
            />{' '}
            {c.title}
          </label>
        ))}
      </div>
      <label>
        <input
          type="checkbox"
          checked={replace}
          onChange={e => {
            setReplace(e.target.checked);
            setPreview(null);
          }}
        />{' '}
        {t('eventDay.assign_replace')}
      </label>
      <div>
        <Button variant="secondary" disabled={busy || !ids.length} onClick={() => void run(true)}>
          {t('eventDay.assign_preview')}
        </Button>{' '}
        <Button variant="primary" disabled={busy || !preview} onClick={() => void run(false)}>
          {t('eventDay.assign_apply')}
        </Button>
      </div>
      {preview && (
        <div role="status">
          {preview.competitions.map(c => (
            <section key={c.competitionId}>
              <h4>{c.title}</h4>
              <ul>
                {c.assignments.map(a => (
                  <li key={`${a.poolNumber}-${a.role}-${a.strip}`}>
                    {t('eventDay.assign_line', {
                      pool: a.poolNumber,
                      role: a.role,
                      name: a.referee,
                    })}
                  </li>
                ))}
                {c.warnings.map(w => (
                  <li key={w} className="event-day-conflict">
                    {w}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {preview.skipped.map(s => (
            <p key={s.competitionId} className="event-day-conflict">
              {titles.get(s.competitionId)} : {s.reason}
            </p>
          ))}
        </div>
      )}
      {message && <p role="alert">{message}</p>}
    </div>
  );
};
