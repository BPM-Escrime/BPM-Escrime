/**
 * BPM - Escrime - Paramètres → Salles : pastille rouge de l'onglet Salle (#2706, docs/adr/0067).
 * Réglages du poste `dayBlockedAlert` et `dayBlockedMinutes`, lus par getDayTimeline ; communs
 * à tous les postes de la même base.
 * Licensed under GPL-3.0
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from '../hooks/useTranslation';
import { useToast } from './Toast';
import { stationAvailable, useStationApi } from '../api/stationApi';

interface DayAlert {
  enabled: boolean;
  minutes: number;
}

export const DayAlertSettingsSection: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const api = useStationApi().settings;
  /** null tant que le réglage n'est pas lu */
  const [value, setValue] = useState<DayAlert | null>(null);
  const [minutesDraft, setMinutesDraft] = useState('');

  useEffect(() => {
    let alive = true;
    void api
      .get()
      .then(s => {
        if (!alive) return;
        setValue({ enabled: s.dayBlockedAlert !== false, minutes: s.dayBlockedMinutes });
        setMinutesDraft(String(s.dayBlockedMinutes));
      })
      .catch(() => {
        if (alive) setValue({ enabled: true, minutes: 10 });
      });
    return () => {
      alive = false;
    };
  }, [api]);

  if (!stationAvailable()) return null;

  const save = async (patch: { dayBlockedAlert?: boolean; dayBlockedMinutes?: number }) => {
    try {
      const s = await api.update(patch);
      setValue({ enabled: s.dayBlockedAlert !== false, minutes: s.dayBlockedMinutes });
      setMinutesDraft(String(s.dayBlockedMinutes));
    } catch {
      showToast(t('settings.day_alert_error'), 'error');
      if (value) setMinutesDraft(String(value.minutes));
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
    </div>
  );
};

export default DayAlertSettingsSection;
