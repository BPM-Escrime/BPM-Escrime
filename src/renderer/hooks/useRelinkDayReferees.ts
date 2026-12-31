/**
 * BPM - Escrime - Épreuve répartie (#2703, docs/adr/0119 §5) : à l'ouverture, le jour venu,
 * d'une journée suivante, les fiches d'arbitre sont reliées à ceux de cette journée.
 * Licensed under GPL-3.0
 */
import { useEffect } from 'react';
import { localToday } from '../../shared/utils/birthDate';
import { useStationApi } from '../api/stationApi';

export function useRelinkDayReferees(dayId: string | null): void {
  const api = useStationApi().eventDay;
  useEffect(() => {
    if (!dayId) return;
    void (async () => {
      try {
        const day = (await api.list()).find(d => d.id === dayId);
        if (day?.continuedIds?.length && day.date === localToday()) await api.syncReferees(dayId);
      } catch {
        // Poste sans droit ou hors ligne : le bouton de synchronisation reste
      }
    })();
  }, [api, dayId]);
}
