/**
 * BPM - Escrime - Indisponibilités datées d'une journée (#2700, docs/adr/0068) : arrivée et départ
 * d'un arbitre (cellule du tableau des arbitres), fenêtres des pistes (échauffement, cérémonie,
 * réservation). Saisie « HH:MM » sur la date de la journée ; écrit par le contrat.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { DayUnavailability } from '../../shared/types/eventDay';
import type { Input } from '../../shared/api/contract';
import {
  STRIP_REASONS,
  localHhmm,
  localInstant,
  presenceOf,
} from '../../shared/domain/availability/availability';
import { useTranslation } from '../hooks/useTranslation';
import { useStationApi } from '../api/stationApi';
import { Button } from './common/Button';
import { Icon } from './common/Icon';

/** Motifs d'une fenêtre ajoutée (l'arrivée et le départ passent par la présence) */
type WindowReason = Input<'addDayUnavailability'>['reason'];

type TFn = (key: string, params?: Record<string, string | number>) => string;

/** « Arrive à 12:00 · Part à 17:00 · Indisponible 12:30–13:15 » ; null si aucune fenêtre */
export function presenceText(windows: readonly DayUnavailability[], t: TFn): string | null {
  const { arrival, departure } = presenceOf(windows);
  const parts: string[] = [];
  if (arrival) parts.push(t('eventDay.presence_arrival', { time: localHhmm(arrival) ?? '' }));
  if (departure) parts.push(t('eventDay.presence_departure', { time: localHhmm(departure) ?? '' }));
  for (const w of windows) {
    if (w.reason === 'arrival' || w.reason === 'departure') continue;
    // Arbitre qui tire : créneau de poule calculé (docs/adr/0071 §4)
    parts.push(
      t(w.reason === 'fencing' ? 'eventDay.presence_fencing' : 'eventDay.presence_window', {
        from: localHhmm(w.start) ?? '…',
        to: localHhmm(w.end) ?? '…',
      })
    );
  }
  return parts.length ? parts.join(' · ') : null;
}

/** Arrivée et départ d'un arbitre de la journée : enregistrés à la sortie du champ */
export const RefereePresenceInputs: React.FC<{
  dayId: string;
  date: string;
  dayRefereeId: string;
  name: string;
  windows: readonly DayUnavailability[];
  onSaved: () => void;
  onError: (message: string) => void;
}> = ({ dayId, date, dayRefereeId, name, windows, onSaved, onError }) => {
  const { t } = useTranslation();
  const api = useStationApi().eventDay;
  const saved = presenceOf(windows);
  const [arrival, setArrival] = useState(localHhmm(saved.arrival) ?? '');
  const [departure, setDeparture] = useState(localHhmm(saved.departure) ?? '');
  const save = async (a: string, d: string) => {
    if (a === (localHhmm(saved.arrival) ?? '') && d === (localHhmm(saved.departure) ?? '')) return;
    try {
      await api.setRefereePresence(
        dayId,
        dayRefereeId,
        a ? localInstant(date, a) : null,
        d ? localInstant(date, d) : null
      );
      onSaved();
    } catch {
      onError(t('eventDay.presence_refused'));
      setArrival(localHhmm(saved.arrival) ?? '');
      setDeparture(localHhmm(saved.departure) ?? '');
    }
  };
  return (
    <span className="event-day-presence">
      <input
        type="time"
        className="form-input event-day-input--time"
        aria-label={t('eventDay.arrival_of', { name })}
        title={t('eventDay.arrival')}
        value={arrival}
        onChange={e => setArrival(e.target.value)}
        onBlur={() => void save(arrival, departure)}
      />
      <span aria-hidden="true">–</span>
      <input
        type="time"
        className="form-input event-day-input--time"
        aria-label={t('eventDay.departure_of', { name })}
        title={t('eventDay.departure')}
        value={departure}
        onChange={e => setDeparture(e.target.value)}
        onBlur={() => void save(arrival, departure)}
      />
    </span>
  );
};

/** Fenêtres datées des pistes de la salle : liste et ajout */
export const DayStripWindowsPanel: React.FC<{
  dayId: string;
  date: string;
  stripCount: number;
  windows: readonly DayUnavailability[];
  onChanged: () => void;
}> = ({ dayId, date, stripCount, windows, onChanged }) => {
  const { t } = useTranslation();
  const api = useStationApi().eventDay;
  const [draft, setDraft] = useState({
    strip: 1,
    from: '',
    to: '',
    reason: 'warmup' as WindowReason,
  });
  const [error, setError] = useState('');
  const stripWindows = windows.filter(w => w.resource === 'strip');

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.addUnavailability({
        dayId,
        resource: 'strip',
        strip: draft.strip,
        start: draft.from ? localInstant(date, draft.from) : null,
        end: draft.to ? localInstant(date, draft.to) : null,
        reason: draft.reason,
      });
      setDraft({ ...draft, from: '', to: '' });
      onChanged();
    } catch {
      setError(t('eventDay.strip_window_refused'));
    }
  };
  const remove = async (id: string) => {
    await api.removeUnavailability(dayId, id).catch(() => false);
    onChanged();
  };

  return (
    <div className="event-day-strip-windows">
      <p className="text-muted">{t('eventDay.strip_windows_hint')}</p>
      {stripWindows.length > 0 && (
        <ul>
          {stripWindows.map(w => (
            <li key={w.id}>
              {t('eventDay.strip', { n: w.strip ?? 0 })} · {localHhmm(w.start) ?? '…'}–
              {localHhmm(w.end) ?? '…'} · {t(`eventDay.reason_${w.reason}`)}{' '}
              <button
                type="button"
                className="is-54fefa"
                aria-label={t('actions.delete')}
                title={t('actions.delete')}
                onClick={() => void remove(w.id)}
              >
                <Icon icon={Trash2} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="event-day-row event-day-row--end">
        <label className="form-label event-day-field">
          {t('eventDay.strip_label')}
          <select
            className="form-input"
            value={draft.strip}
            onChange={e => setDraft({ ...draft, strip: Number(e.target.value) })}
          >
            {Array.from({ length: stripCount }, (_, i) => i + 1).map(n => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="form-label event-day-field">
          {t('eventDay.window_from')}
          <input
            type="time"
            className="form-input event-day-input--time"
            value={draft.from}
            onChange={e => setDraft({ ...draft, from: e.target.value })}
          />
        </label>
        <label className="form-label event-day-field">
          {t('eventDay.window_to')}
          <input
            type="time"
            className="form-input event-day-input--time"
            value={draft.to}
            onChange={e => setDraft({ ...draft, to: e.target.value })}
          />
        </label>
        <label className="form-label event-day-field">
          {t('eventDay.window_reason')}
          <select
            className="form-input"
            value={draft.reason}
            onChange={e => setDraft({ ...draft, reason: e.target.value as WindowReason })}
          >
            {STRIP_REASONS.map(r => (
              <option key={r} value={r}>
                {t(`eventDay.reason_${r}`)}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="secondary" size="sm" disabled={!draft.from && !draft.to}>
          {t('eventDay.add_strip_window')}
        </Button>
      </form>
      {error && (
        <p role="alert" className="event-day-conflict">
          {error}
        </p>
      )}
    </div>
  );
};

/** Pause repas saisie pour plusieurs arbitres en une fois (#2712, docs/adr/0068 §6) */
export const DayRefereeBreakForm: React.FC<{
  dayId: string;
  date: string;
  referees: readonly { id: string; name: string }[];
  onChanged: () => void;
}> = ({ dayId, date, referees, onChanged }) => {
  const { t } = useTranslation();
  const api = useStationApi().eventDay;
  const [draft, setDraft] = useState({ from: '12:00', to: '13:30', minutes: '45' });
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState('');
  // Repliée : la liste des noms ne double pas le tableau des arbitres
  const [open, setOpen] = useState(false);
  const ids = referees.filter(r => !excluded.has(r.id)).map(r => r.id);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.addRefereeBreaks({
        dayId,
        dayRefereeIds: ids,
        start: localInstant(date, draft.from) ?? '',
        end: localInstant(date, draft.to) ?? '',
        ...(draft.minutes ? { durationMinutes: Number(draft.minutes) } : {}),
      });
      onChanged();
    } catch {
      setError(t('eventDay.break_refused'));
    }
  };
  const toggle = (id: string) => {
    const next = new Set(excluded);
    if (!next.delete(id)) next.add(id);
    setExcluded(next);
  };

  if (!open) {
    return (
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        {t('eventDay.break_title')}
      </Button>
    );
  }
  return (
    <form onSubmit={add} className="event-day-strip-windows">
      <h4>{t('eventDay.break_title')}</h4>
      <p className="text-muted">{t('eventDay.break_hint')}</p>
      <fieldset className="event-day-row">
        <legend className="form-label">{t('eventDay.referees')}</legend>
        {referees.map(r => (
          <label key={r.id}>
            <input type="checkbox" checked={!excluded.has(r.id)} onChange={() => toggle(r.id)} />{' '}
            {r.name}
          </label>
        ))}
      </fieldset>
      <div className="event-day-row event-day-row--end">
        {(['from', 'to'] as const).map(key => (
          <label key={key} className="form-label event-day-field">
            {t(`eventDay.window_${key}`)}
            <input
              type="time"
              required
              className="form-input event-day-input--time"
              value={draft[key]}
              onChange={e => setDraft({ ...draft, [key]: e.target.value })}
            />
          </label>
        ))}
        <label className="form-label event-day-field">
          {t('eventDay.break_minutes')}
          <input
            type="number"
            min={5}
            max={600}
            className="form-input event-day-input--time"
            value={draft.minutes}
            onChange={e => setDraft({ ...draft, minutes: e.target.value })}
          />
        </label>
        <Button type="submit" variant="secondary" size="sm" disabled={!ids.length}>
          {t('eventDay.add_break')}
        </Button>
      </div>
      {error && (
        <p role="alert" className="event-day-conflict">
          {error}
        </p>
      )}
    </form>
  );
};
