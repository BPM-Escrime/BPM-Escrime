/**
 * BPM - Escrime - Indisponibilités datées des arbitres de l'épreuve (#2700, docs/adr/0068) :
 * arrivée, départ, pauses, par arbitre de l'épreuve (même clé que useBusyElsewhere).
 * Licensed under GPL-3.0
 */
import { useEffect, useState } from 'react';
import type { DayUnavailability } from '../../shared/types/eventDay';
import { stationAvailable, useStationApi } from '../api/stationApi';

const POLL_MS = 30_000;

/** Hors journée ou hors poste : aucune fenêtre */
export function useRefereeAbsences(
  competitionId: string | undefined
): Record<string, DayUnavailability[]> {
  const [absences, setAbsences] = useState<Record<string, DayUnavailability[]>>({});
  const api = useStationApi().eventDay;
  useEffect(() => {
    if (!competitionId || !stationAvailable()) return;
    let alive = true;
    const load = () =>
      api
        .getRefereeAbsences(competitionId)
        .then(r => {
          if (alive) setAbsences(r ?? {});
        })
        .catch(() => {
          /* journée indisponible : rien à signaler */
        });
    void load();
    const timer = setInterval(load, POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [api, competitionId]);
  return absences;
}
