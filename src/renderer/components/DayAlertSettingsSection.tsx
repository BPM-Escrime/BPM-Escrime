/**
 * BPM - Escrime - Paramètres → Salles : pastille rouge de l'onglet Salle (#2706, docs/adr/0067)
 * et repos entre deux tours du planificateur (#1958, docs/adr/0069 §4).
 * Seuil de retard du plan publié (#2702, docs/adr/0078 §7) : orange et bandeau « Publier ».
 * Réglages du poste `dayBlockedAlert`, `dayBlockedMinutes`, `dayRestMinutes` et `dayLateMinutes`,
 * lus par getDayTimeline ; communs à tous les postes de la même base.
 * Licensed under GPL-3.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from '../hooks/useTranslation';
import { useToast } from './Toast';
import { stationAvailable, useStationApi } from '../api/stationApi';

interface DayAlert {
  enabled: boolean;
  minutes: number;
  rest: number;
  late: number;
}

export const DayAlertSettingsSection: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const api = useStationApi().settings;
  /** null tant que le réglage n'est pas lu */
  const [value, setValue] = useState<DayAlert | null>(null);
  const [minutesDraft, setMinutesDraft] = useState('');
  const [restDraft, setRestDraft] = useState('');
  const [lateDraft, setLateDraft] = useState('');

  const apply = useCallback(
    (s: {
      dayBlockedAlert?: boolean;
      dayBlockedMinutes: number;
      dayRestMinutes: number;
      dayLateMinutes: number;
    }) => {
      setValue({
        enabled: s.dayBlockedAlert !== false,
        minutes: s.dayBlockedMinutes,
        rest: s.dayRestMinutes,
        late: s.dayLateMinutes,
      });
      setMinutesDraft(String(s.dayBlockedMinutes));
      setRestDraft(String(s.dayRestMinutes));
      setLateDraft(String(s.dayLateMinutes));
    },
    []
  );

  useEffect(() => {
    let alive = true;
    void api
      .get()
      .then(s => {
        if (!alive) return;
        apply(s);
      })
      .catch(() => {
        if (!alive) return;
        setValue({ enabled: true, minutes: 10, rest: 10, late: 15 });
        setMinutesDraft('10');
        setRestDraft('10');
        setLateDraft('15');
      });
    return () => {
      alive = false;
    };
  }, [api, apply]);

  if (!stationAvailable()) return null;

  const save = async (patch: {
    dayBlockedAlert?: boolean;
    dayBlockedMinutes?: number;
    dayRestMinutes?: number;
    dayLateMinutes?: number;
  }) => {
    try {
      apply(await api.update(patch));
    } catch {
      showToast(t('settings.day_alert_error'), 'error');
      if (value) {
        setMinutesDraft(String(value.minutes));
        setRestDraft(String(value.rest));
        setLateDraft(String(value.late));
      }
    }
  };

  const commitMinutes = () => {
    const n = Number(minutesDraft);
    if (!value || n === value.minutes) return;
    if (!Number.isInteger(n) || n < 1 || n > 120) {
      setMinutesDraft(String(value.minutes));
      showToast(t('settings.day_alert_error'), 'error');
      return;
    }
    void save({ dayBlockedMinutes: n });
  };

  /** Repos entre deux tours du planificateur, 0 à 60 min (docs/adr/0069 §4) */
  const commitRest = () => {
    const n = Number(restDraft);
    if (!value || n === value.rest) return;
    if (restDraft.trim() === '' || !Number.isInteger(n) || n < 0 || n > 60) {
      setRestDraft(String(value.rest));
      showToast(t('settings.day_alert_error'), 'error');
      return;
    }
    void save({ dayRestMinutes: n });
  };

  /** Retard à partir duquel l'orange et le bandeau « Publier » apparaissent, 1 à 120 min (ADR-0078 §7) */
  const commitLate = () => {
    const n = Number(lateDraft);
    if (!value || n === value.late) return;
    if (lateDraft.trim() === '' || !Number.isInteger(n) || n < 1 || n > 120) {
      setLateDraft(String(value.late));
      showToast(t('settings.day_alert_error'), 'error');
      return;
    }
    void save({ dayLateMinutes: n });
  };

  return (
    <div className="form-group">
      <label className="day-alert-title">{t('settings.day_alert_title')}</label>
      <p className="day-alert-hint">{t('settings.day_alert_hint')}</p>
      <label className="u-row cursor-pointer">
        <input
          type="checkbox"
          checked={value?.enabled === true}
          disabled={value === null}
          onChange={e => void save({ dayBlockedAlert: e.target.checked })}
        />
        <span>{t('settings.day_alert_enable')}</span>
      </label>
      <label className="u-row">
        <span>{t('settings.day_alert_minutes')}</span>
        <input
          type="number"
          className="form-input day-alert-minutes"
          min={1}
          max={120}
          value={minutesDraft}
          disabled={value === null || !value.enabled}
          onChange={e => setMinutesDraft(e.target.value)}
          onBlur={commitMinutes}
          onKeyDown={e => {
            if (e.key === 'Enter') commitMinutes();
          }}
        />
      </label>
      <label className="u-row">
        <span>{t('settings.day_rest_minutes')}</span>
        <input
          type="number"
          className="form-input day-alert-minutes"
          min={0}
          max={60}
          value={restDraft}
          disabled={value === null}
          onChange={e => setRestDraft(e.target.value)}
          onBlur={commitRest}
          onKeyDown={e => {
            if (e.key === 'Enter') commitRest();
          }}
        />
      </label>
      <p className="day-alert-hint">{t('settings.day_rest_hint')}</p>
      <label className="u-row">
        <span>{t('settings.day_late_minutes')}</span>
        <input
          type="number"
          className="form-input day-alert-minutes"
          min={1}
          max={120}
          value={lateDraft}
          disabled={value === null}
          onChange={e => setLateDraft(e.target.value)}
          onBlur={commitLate}
          onKeyDown={e => {
            if (e.key === 'Enter') commitLate();
          }}
        />
      </label>
      <p className="day-alert-hint">{t('settings.day_late_hint')}</p>
    </div>
  );
};

export default DayAlertSettingsSection;
