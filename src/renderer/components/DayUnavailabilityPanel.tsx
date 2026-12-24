/**
 * BPM - Escrime - Indisponibilités datées d'une journée (#2700, docs/adr/0068) : arrivée et départ
 * d'un arbitre (cellule du tableau des arbitres), fenêtres des pistes (échauffement, cérémonie,
 * réservation), pause commune à plusieurs arbitres (#2712). Saisie « HH:MM » sur la date de la
 * journée ; écrit par le contrat.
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

/**
 * Pause des arbitres (#2712) : une plage saisie une fois pour les arbitres cochés (tous par
 * défaut), soit une fenêtre `break` par arbitre (addDayUnavailability, docs/adr/0068). Les pauses
 * de même plage sont listées et retirées ensemble.
 */
export const DayRefereeBreaksPanel: React.FC<{
  dayId: string;
  date: string;
  referees: readonly { id: string; name: string }[];
  windows: readonly DayUnavailability[];
  onChanged: () => void;
}> = ({ dayId, date, referees, windows, onChanged }) => {
  const { t } = useTranslation();
  const api = useStationApi().eventDay;
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [everyone, setEveryone] = useState(true);
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const groups = new Map<string, DayUnavailability[]>();
  for (const w of windows) {
    if (w.resource !== 'referee' || w.reason !== 'break') continue;
    const key = `${localHhmm(w.start) ?? '…'}–${localHhmm(w.end) ?? '…'}`;
    groups.set(key, [...(groups.get(key) ?? []), w]);
  }
  const chosen = everyone ? referees : referees.filter(r => !excluded.has(r.id));

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const start = localInstant(date, from);
    const end = localInstant(date, to);
    // Pause identique déjà saisie : pas de doublon
    const same = new Set((groups.get(`${from}–${to}`) ?? []).map(w => w.dayRefereeId as string));
    let failed = 0;
    for (const r of chosen.filter(r => !same.has(r.id))) {
      try {
        await api.addUnavailability({
          dayId,
          resource: 'referee',
          dayRefereeId: r.id,
          start,
          end,
          reason: 'break',
        });
      } catch {
        failed++;
      }
    }
    setBusy(false);
    if (failed > 0) setError(t('eventDay.break_refused', { count: failed }));
    else {
      setFrom('');
      setTo('');
    }
    onChanged();
  };
  const remove = async (list: DayUnavailability[]) => {
    for (const w of list) await api.removeUnavailability(dayId, w.id).catch(() => false);
    onChanged();
  };
  const nameOf = (id: string | null) => referees.find(r => r.id === id)?.name ?? '';

  return (
    <div className="event-day-breaks">
      <p className="text-muted">{t('eventDay.breaks_hint')}</p>
      {groups.size > 0 && (
        <ul>
          {[...groups.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([range, list]) => (
              <li key={range}>
                {range} ·{' '}
                {referees.every(r => list.some(w => w.dayRefereeId === r.id))
                  ? t('eventDay.all_referees')
                  : list.map(w => nameOf(w.dayRefereeId)).join(', ')}{' '}
                <button
                  type="button"
                  className="is-54fefa"
                  aria-label={t('eventDay.remove_break', { range })}
                  title={t('eventDay.remove_break', { range })}
                  onClick={() => void remove(list)}
                >
                  <Icon icon={Trash2} />
                </button>
              </li>
            ))}
        </ul>
      )}
      <form onSubmit={add}>
        <fieldset className="event-day-row">
          <legend>{t('eventDay.break_referees')}</legend>
          <label className="form-label">
            <input
              type="checkbox"
              checked={everyone}
              onChange={e => setEveryone(e.target.checked)}
            />{' '}
            {t('eventDay.all_referees')}
          </label>
          {!everyone &&
            referees.map(r => (
              <label key={r.id} className="form-label">
                <input
                  type="checkbox"
                  checked={!excluded.has(r.id)}
                  onChange={e => {
                    const next = new Set(excluded);
                    if (e.target.checked) next.delete(r.id);
                    else next.add(r.id);
                    setExcluded(next);
                  }}
                />{' '}
                {r.name}
              </label>
            ))}
        </fieldset>
        <div className="event-day-row event-day-row--end">
          <label className="form-label event-day-field">
            {t('eventDay.break_from')}
            <input
              type="time"
              className="form-input event-day-input--time"
              value={from}
              onChange={e => setFrom(e.target.value)}
            />
          </label>
          <label className="form-label event-day-field">
            {t('eventDay.break_to')}
            <input
              type="time"
              className="form-input event-day-input--time"
              value={to}
              onChange={e => setTo(e.target.value)}
            />
          </label>
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            loading={busy}
            disabled={!from || !to || chosen.length === 0}
          >
            {t('eventDay.add_break')}
          </Button>
        </div>
      </form>
      {error && (
        <p role="alert" className="event-day-conflict">
          {error}
        </p>
      )}
    </div>
  );
};
