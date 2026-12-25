/**
 * BPM - Escrime - Export d'un événement (#2707, docs/adr/0117) : journées cochées, mot de passe
 * facultatif, un fichier .bpm.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import type { EventDay } from '../../shared/types/eventDay';
import { useTranslation } from '../hooks/useTranslation';
import { DATA_FILE_FILTERS, saveDataFile, useFilesApi } from '../api/filesApi';
import { usePlatform } from '../platform/PlatformContext';
import { Button } from './common/Button';

interface Props {
  days: ReadonlyArray<Pick<EventDay, 'id' | 'name' | 'date'>>;
  dayId: string;
}

export const EventArchiveExport: React.FC<Props> = ({ days, dayId }) => {
  const { t } = useTranslation();
  const api = useFilesApi();
  const platform = usePlatform();
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set([dayId]));
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (replay = false) => {
    setBusy(true);
    setMessage('');
    try {
      const file = replay
        ? await api.dayReplayFile(dayId)
        : await api.eventFile([...checked], password || undefined);
      const filters = replay ? DATA_FILE_FILTERS.json : DATA_FILE_FILTERS.bpm;
      const saved = await saveDataFile(platform, file, { filters });
      if (saved) setMessage(t('eventDay.export_done'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="event-day-export">
      <h3>{t('eventDay.export_title')}</h3>
      <p className="text-muted">{t('eventDay.export_hint')}</p>
      <div className="event-day-weapons">
        {days.map(d => (
          <label key={d.id}>
            <input
              type="checkbox"
              checked={checked.has(d.id)}
              onChange={e => {
                const next = new Set(checked);
                if (e.target.checked) next.add(d.id);
                else next.delete(d.id);
                setChecked(next);
              }}
            />{' '}
            {d.date} — {d.name}
          </label>
        ))}
      </div>
      <label>
        {t('eventDay.export_password')}{' '}
        <input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={e => setPassword(e.target.value)}
        />
      </label>
      <div>
        <Button variant="secondary" disabled={busy || !checked.size} onClick={() => void run()}>
          {t('eventDay.export_button')}
        </Button>{' '}
        <Button
          variant="secondary"
          disabled={busy}
          title={t('eventDay.replay_hint')}
          onClick={() => void run(true)}
        >
          {t('eventDay.replay_button')}
        </Button>
      </div>
      <p role="status">{message}</p>
    </div>
  );
};
