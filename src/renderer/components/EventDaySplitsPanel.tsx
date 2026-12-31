/**
 * BPM - Escrime - Épreuve répartie sur plusieurs journées (#2703, docs/adr/0119) : depuis la
 * première journée, tour de reprise et heure de chaque journée suivante. Règles et refus : moteur.
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../shared/api/client';
import type { DaySplit } from '../../shared/types/eventDay';
import type { Competition } from '../../shared/types';
import type { EventDay } from '../../shared/types/eventDay';
import { useTranslation } from '../hooks/useTranslation';
import { useStationApi } from '../api/stationApi';

const SIZES = [64, 32, 16, 8, 4, 2];

interface Props {
  /** Première journée des épreuves listées */
  day: EventDay;
  days: EventDay[];
  competitions: Competition[];
  onChanged: () => void;
  onError: (message: string) => void;
}

export const EventDaySplitsPanel: React.FC<Props> = ({
  day,
  days,
  competitions,
  onChanged,
  onError,
}) => {
  const { t } = useTranslation();
  const api = useStationApi().eventDay;
  const [splits, setSplits] = useState<Record<string, DaySplit[]>>({});
  const later = days
    .filter(d => d.date > day.date)
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  const ids = competitions.map(c => c.id).join();

  const load = useCallback(
    () =>
      Promise.all(
        ids
          .split(',')
          .filter(Boolean)
          .map(async id => [id, await api.getDaySplits(id)] as const)
      )
        .then(list => setSplits(Object.fromEntries(list)))
        .catch(() => undefined),
    [api, ids]
  );
  useEffect(() => {
    void load();
  }, [load]);

  if (later.length === 0 || competitions.length === 0) return null;

  const save = async (competitionId: string, next: DaySplit[]) => {
    onError('');
    try {
      await api.setDaySplits(competitionId, next);
      onChanged();
    } catch (error) {
      // Refus de répartition traduits (ADR-0009) ; sinon le message du moteur
      if (error instanceof ApiError && error.code.startsWith('day_split_'))
        onError(t(`apiError.${error.code}`));
      else onError(error instanceof Error ? error.message : String(error));
    }
    await load();
  };

  /** Remplace la ligne d'une journée ; `fromRound` vide : l'épreuve n'y continue pas */
  const change = (competitionId: string, eventDayId: string, patch: Partial<DaySplit>) => {
    const current = splits[competitionId] ?? [];
    const own = current.find(s => s.eventDayId === eventDayId);
    const line = { eventDayId, fromRound: '', scratchAt: null, ...own, ...patch };
    void save(competitionId, [
      ...current.filter(s => s.eventDayId !== eventDayId),
      ...(line.fromRound ? [line] : []),
    ]);
  };

  return (
    <>
      <h3>{t('eventDay.split_title')}</h3>
      <p className="text-muted">{t('eventDay.split_hint')}</p>
      {competitions.map(c =>
        later.map(d => {
          const own = splits[c.id]?.find(s => s.eventDayId === d.id);
          return (
            <div key={`${c.id}-${d.id}`} className="event-day-row">
              <strong>{c.title}</strong>
              <label className="form-label">
                {d.name} · {d.date}
                <select
                  className="form-input"
                  data-testid={`event-day-split-${c.id}-${d.id}`}
                  value={own?.fromRound ?? ''}
                  onChange={e => change(c.id, d.id, { fromRound: e.target.value })}
                >
                  <option value="">{t('eventDay.split_none')}</option>
                  {SIZES.map(size => (
                    <option key={size} value={`T${size}`}>
                      {size === 2 ? t('eventDay.split_final') : t('eventDay.split_from', { size })}
                    </option>
                  ))}
                </select>
              </label>
              {own && (
                <label className="form-label">
                  {t('eventDay.split_time')}
                  <input
                    className="form-input"
                    type="time"
                    value={own.scratchAt ?? ''}
                    onChange={e => change(c.id, d.id, { scratchAt: e.target.value || null })}
                  />
                </label>
              )}
            </div>
          );
        })
      )}
    </>
  );
};
